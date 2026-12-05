# Protocol

**Requires a cc with `#open/<kind>/` link support and manifest `handles`** (cc's `docs/plugin-ui.md` → Open links, `docs/plugins/manifest.md` → `handles`). An older cc rejects the manifest with `unknown key 'handles'` and marks the whole plugin `invalid`.

## Request guard (every `/api/*` except `/api/health`)
- Every request must carry `X-Code-Editor: 1` (`CSRF_HEADER` in `src/http/security.js`); without it, 403 `REQUEST_REFUSED`. A cross-site `<img>` or form cannot set a custom header, and a cross-origin `fetch` that does needs a preflight this backend never grants, so an Origin-less cross-site GET cannot trigger target-side work (search, listing). cc's proxy replays request headers unchanged, so the header reaches the backend. `api()` in the frontend sets it.
- Origin↔Host must match by host and port under Origin's scheme; a Host naming the backend's own listen port by a non-loopback name is refused. Non-GET/HEAD requests require an Origin. Refusal: 403 `REQUEST_REFUSED`.
- Non-GET/HEAD requests require `Content-Type: application/json` (415 `UNSUPPORTED_MEDIA_TYPE`).
- Every `/api` response carries `Cache-Control: no-store`.
- JSON body limits: `WRITE_BODY_LIMIT` for `PUT api/file`, `SMALL_BODY_LIMIT` elsewhere (413 `TOO_LARGE`).

## CSP (every response, including 404/503 and parser-rejected requests)
`CSP` in `src/http/security.js`, with `X-Content-Type-Options: nosniff` and `Referrer-Policy: no-referrer`:

```
default-src 'none'; script-src 'self'; worker-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'self'; base-uri 'none'; form-action 'none'
```

## Endpoints (relative URLs; target = `project` + optional `worktree`)
| Request | Body / query | 200 |
|---|---|---|
| `GET api/health` | — | `{ok}` |
| `GET api/roots` | — | `{projects: [{name, workspace (string or null), system, remoteId, unreachable, degraded, path, worktrees: [{name, branch, path}]}]}`; `path` = the root's absolute path on its System (cc's `path` / `worktreePath`), null when cc reports none |
| `GET api/sessions` | — | `{sessions: [{sessionId, label}]}`: cc's live sessions (status not `exited`/`crashed`, non-null `sessionId`); `label` = cc's `displayLabel`; no other field passes through |
| `GET api/list` | `path` ('' = root) | `{path, entries: [{name, kind: file\|dir\|symlink\|other, target?: file\|dir\|other\|outside\|git\|broken, ignored, unsupported?}], truncated}` dirs first |
| `GET api/file` | `path` | `{path, size, kind: text\|binary, content?, hash?, truncated, readOnly, limitBytes}`; `hash` = sha256 of the bytes read (absent when truncated) |
| `PUT api/file` | `{path, content, expectedHash: string\|null}` (null = must not exist) | `{hash, size}`; stale → 409 `SAVE_CONFLICT {currentHash: string\|null}` |
| `POST api/entries` | `{path, type: file\|dir}` | 201 `{path}` |
| `POST api/rename` | `{from, to}` | `{from, to}` |
| `POST api/delete` | `{path}` | `{path}` |
| `GET api/search` | `q`, `regex=0\|1`, `case=0\|1` | `{engine, files: [{path, matches: [{line, text}]}], total, truncated, limit}` |
| `GET api/files` | — | `{engine, files, truncated, limit}` |

Paths are project-relative POSIX: no leading `/`, empty, `.`/`..` segments or `.git` segment (any letter case) (400 `INVALID_ARGUMENT` before reaching cc); `''` is allowed only for list.

## Refusal codes
`{error, code, …}` with: INVALID_ARGUMENT 400, NOT_A_DIRECTORY 400, NOT_A_FILE 400, SEARCH_INVALID 400, REQUEST_REFUSED 403, PATH_OUTSIDE_ROOT 403, PATH_REFUSED 403, PERMISSION_DENIED 403, NOT_FOUND 404, PROJECT_UNKNOWN 404, WORKTREE_UNKNOWN 404, ALREADY_EXISTS 409, SAVE_CONFLICT 409, TOO_LARGE 413, UNSUPPORTED_MEDIA_TYPE 415, OP_FAILED 422, OUTPUT_TOO_LARGE 422, INTERNAL 500, SEARCH_UNAVAILABLE 501, TOOL_MISSING 501, SYSTEM_UNREACHABLE 502 (`detail` = cc's code), CONDUCTOR_UNAVAILABLE 503, TIMEOUT 504. Source: `HTTP_STATUS` in `src/refusals.js`.

## ops.sh contract
Run as `sh -c <script> code-editor <op> <args…>`, cwd = the project's tree, `LC_ALL=C`. Ops: `list rel max`, `read rel cap`, `write rel expectedHash|-` (content on stdin), `create`, `mkdir`, `rename from to`, `delete`, `search fixed|regex sensitive|insensitive max snipBytes pattern`, `files max` (git engine: the paths, then a `/ignored` marker and the tracked files an ignore rule matches, to be subtracted). Exit codes map to refusals in `EXIT_REFUSALS` (`src/fs/script.js`): 65 NOT_FOUND, 66 PATH_OUTSIDE_ROOT, 67 ALREADY_EXISTS, 68 SAVE_CONFLICT (stdout = current hash or `-`), 69 NOT_A_DIRECTORY, 70 NOT_A_FILE, 71 PATH_REFUSED, 72 PERMISSION_DENIED, 73 SEARCH_INVALID (stderr = message), 74 SEARCH_UNAVAILABLE, 75 TOOL_MISSING (stderr = tool); any other non-zero → OP_FAILED. `list` output: NUL-separated `kind\0name\0` records (kinds `d f o l:d l:f l:o l:outside l:git l:broken`), then optional `/truncated\0`, then `/ignored\0` + paths.

## UI route keys
- `?project=&worktree=&file=` (replaceState; never the hash). The revealed line is not persisted.
- cc keys (`CC_KEYS` in `frontend/src/state/route.ts`) are consumed on load and on `popstate`: removed from the URL, which then holds the current route (on load: no route until the request resolves). Values render as text only.
- `ccProject`/`ccWorktree`: the root, validated against `api/roots` by name (`resolveCcRequest`, `frontend/src/state/roots.ts`); unknown → `Project not found: <project>[ / <worktree>]` notice, the open root is left alone. Sent by cc's ⋮ menu items, and by the open route (below).
- `ccFile`: the file under that root (root-relative POSIX: relative to the worktree when `ccWorktree` is set). Absent or empty → the root opens with no file (the ⋮ menu form). Present → it must pass `relPathError` (`frontend/src/lib/paths.ts`, the backend's relative-path rules), else an `Invalid file path: <ccFile>` notice and the open root is left alone; valid → the file opens and `ccLine`/`ccEndLine` are revealed.
- `ccLine`/`ccEndLine`: the range (rules in the legacy table below). Read only with `ccFile` or `ccPath`.
- `ccPath`: a legacy deep link (below). `ccPath` wins when both forms arrive.

## Open links (emitted)
```
http://cc.internal/#open/file/?project=<project>[&worktree=<worktree>]&path=<relative path>[&line=<n>[&endLine=<m>]]
http://cc.internal/#open/file/?path=<absolute path>[&line=<n>[&endLine=<m>]]
```
cc's generic file link; cc owns the grammar, the params and the resolution (cc's `docs/plugin-ui.md` → Open links, `fileKind` in its `shared/linkKinds.ts`). cc resolves the link, asks every `file` handler (below) and opens the willing one.
- **Context chip** (`ccLink`, `frontend/src/lib/ccLink.ts`): always the explicit first form, from the tab's own project, worktree (omitted for the main checkout) and root-relative path. It is correct on every System; an absolute path resolves only against cc's local projects.
- **Conductor convention** (`conventions/code-links.md`): the absolute second form; the explicit form only for a project on a remote System ([features → Session link convention](features.md#session-link-convention)).

**Encoding:** the query is form-urlencoded. Every value is written through `encodeLinkParam` (`frontend/src/lib/ccLink.ts`): `A–Z a–z 0–9 / . _ -` raw, every other character percent-encoded as its UTF-8 bytes.

| Raw | What goes wrong |
|---|---|
| `+` | Decodes as a space. |
| `&` | Ends the value: the rest becomes an unknown parameter, and cc refuses the link. |
| `%` | Starts a percent-escape: the value is corrupted. |
| space, `(`, `)`, `<`, `>` | A space ends an autolink and is invalid in a markdown link destination; an unbalanced parenthesis ends the destination. |
| `?` | A query *before* the `#` makes cc refuse the link. |
| `/` | Safe raw. |
| non-ASCII | May be raw (the URL parser encodes it as UTF-8). |

The encoded forms and the failure rows are pinned in `OPEN_LINK_FIXTURES` (`frontend/src/test/ccLinkFixtures.ts`), decoded by `lib/ccLink.test.ts` and checked against cc's real `ccLinkIntent` + `fileKind.parse` by `npm run test:cc` ([architecture → Tests](architecture.md#tests)).

## File handler (`handles`)
The manifest declares `handles: [{kind: "file", endpoint: "/cc/open-link"}]` (`OPEN_LINK_PATH`, `src/routes/openLink.js`). cc POSTs `{phase, verb: "open", kind: "file", target}` (`target` = cc's resolved `FileTarget`) from its own server to `http://127.0.0.1:<port>/cc/open-link` with only `Content-Type: application/json`. Logic: `answerOpenLink` / `routeForTarget` in `src/links/openFile.js`.

- **No request guard:** mounted outside `/api`, so the `X-Code-Editor` and Origin↔Host gates do not apply (cc sends neither). Both phases are pure functions of the body (no exec, no cc call, no state), so a cross-site caller gains nothing. Kept: non-JSON → 415 `UNSUPPORTED_MEDIA_TYPE`; body limit `SMALL_BODY_LIMIT`.
- **Willing rule** (no I/O; the file need not exist: for a missing one the page shows the NOT_FOUND refusal): `target.project` is a non-empty string (`project: null`, a path in no project, is declined); `target.path` passes `normalizeRel` (`src/fs/paths.js`: refuses `.`, which is cc's spelling of the root, `..`, empty segments, any `.git` segment in any case, over `MAX_PATH_LENGTH`); the route is at most `CC_LINK_ROUTE_MAX` characters (cc's `LINK_ROUTE_MAX`, pinned by `tests/open-link.cc.test.ts`). Any `system` is accepted: exec reaches remote Systems. `col`/`endCol` are ignored.
- **`phase: "query"`** → 200 `{willing: true}` or `{willing: false}`.
- **`phase: "open"`** → 200 `{result: "route", route}`, or 200 `{error: "<reason>"}` (cc's toast) for a target the rule declines. `route` = `/?ccProject=<p>[&ccWorktree=<w>]&ccFile=<path>[&ccLine=<n>[&ccEndLine=<m>]]`, built with `URLSearchParams` (the page's `parseSearch` decodes it). `ccWorktree` is omitted for the main checkout, `ccLine` when `line` is null, `ccEndLine` unless `endLine > line`. cc shows `#plugin/code-editor<route>`; the page then opens cc's resolved place (UI route keys above), never re-deriving it from `absPath`.
- **400 `INVALID_ARGUMENT`** (cc logs "answered HTTP 400"): `phase` not `query`/`open`; `verb` not `open`; `kind` not `file`; body or `target` not an object; `project` neither null nor a string; `worktree` neither null nor a non-empty string; `path` not a string; `line`/`endLine` neither null nor a positive safe integer.

## Legacy deep links
Still opened, no longer emitted.

```
http://cc.internal/#plugin/code-editor/?ccPath=<absolute path>[&ccLine=<n>[&ccEndLine=<m>]]
```
cc's stable plugin deep-link form; cc frames `/plugins/code-editor/` + the part after `#plugin/code-editor/`, so the query becomes the page's `location.search`.

| Key | Rule |
|---|---|
| `ccPath` | Absolute POSIX path on the project's System: `/`-led, no NUL, no empty (so no trailing `/`), `.` or `..` segment. Otherwise the request is invalid → `No project contains <path>` notice. |
| `ccLine` | Digits only, `1 ≤ n ≤ MAX_LINK_LINE` (`frontend/src/lib/limits.ts`). Invalid or missing → open the file, no reveal (a whole-file link omits it). |
| `ccEndLine` | Digits only, clamped to `MAX_LINK_LINE`; used only when greater than `ccLine`, else a single line. |

**Encoding** (a `ccPath` must be percent-encoded outside `A–Z a–z 0–9 / . _ -`):

| Raw | What goes wrong |
|---|---|
| `#` | cc accepts the link, but in the frame URL it starts the frame's own hash: `ccPath` arrives cut at the `#`. |
| `+` | Decodes as a space. |
| `%`, `&`, `=` | Break percent-decoding or split the query. |
| space, `(`, `)`, `<`, `>` | A space ends an autolink and is invalid in a markdown link destination; an unbalanced parenthesis ends the destination. |
| `?` | Survives inside the fragment; encoded anyway. A query *before* the `#` makes cc refuse the link (it renders as text). |
| `/` | Safe raw; `%2F` also works. |
| non-ASCII | Survives raw (the URL parser encodes it as UTF-8); encoding is also fine. |

The table rows are pinned in `LEGACY_LINK_FIXTURES` (`frontend/src/test/ccLinkFixtures.ts`), decoded by `state/ccLink.test.ts` and checked against cc's real `viewLinkHash` by `npm run test:cc`.

**Resolution** (`placeForPath`, `frontend/src/lib/placeFor.ts`): candidates are every project and worktree `path` from `api/roots` (one trailing `/` stripped) that is a prefix of `ccPath` at a `/` boundary; the longest wins; equal-length ties go to the place equal to `ccBridge.session`'s `(project, worktree)`, else no match. The remainder must pass `relPathError` (`frontend/src/lib/paths.ts`, the backend's relative-path rules). No match → notice, the open root is left alone.

## Context chip
`ccBridge.setChip(sessionId, {title, data})`, built by `buildChip` (`frontend/src/lib/chipContext.ts`) for cc's active session. cc's caps are `CHIP_TITLE_MAX` and `CHIP_DATA_MAX` in its `src/contextChip.ts` (`CC_CHIP_TITLE_MAX` mirrors the first, pinned by `chipContext.cc.test.ts`).

**Title** (`chipTitle`): the file's name, then `:{start}[-{end}]` for a selection. Control characters in the name are percent-encoded (`%XX`, uppercase); a name blank after trim has its whitespace percent-encoded too. A title over `CC_CHIP_TITLE_MAX` is cut in the name (whole code points) and the name ends in `…`; the line suffix is always kept.

**Data, selection:**

````
[{label}]({link}) (project {project}[, worktree {worktree}]){dirtyNote}

{fence}{lang}
{selection}
{fence}
[{truncation marker}]
````

**Data, whole file:**

````
[{label}]({link}) (project {project}[, worktree {worktree}]){fileDirtyNote}
````

- `link`: the explicit open link above (`ccLink`): the tab's project, worktree (omitted for the main checkout) and root-relative path, and for a selection its lines; a whole-file link has no `line`.
- `label`: `{abs}:{start}[-{end}]` (a whole file: `{abs}`), ASCII punctuation other than `/ . - :` backslash-escaped, control characters percent-encoded.
- `dirtyNote` (only when the tab is dirty): ` — the editor buffer has unsaved changes; line numbers refer to the buffer, not the file on disk`. `fileDirtyNote`: ` — the editor buffer has unsaved changes not yet on disk`.
- `fence`: one backtick longer than the longest backtick run in the selection, at least three; cc's own block fence is longer than any run in `data`, so it nests safely. `lang`: the editor's language id for the file.
- A selection over `MAX_CHIP_SELECTION_CHARS` is cut at a line boundary and followed by `[selection truncated: showing lines {start}–{k} of {start}–{end}]`. The data then stays far under `CHIP_DATA_MAX`.
- Result codes cc answers: `INVALID_ARGUMENT`, `SESSION_NOT_LIVE`, `VIEW_ONLY`, `REQUEST_FAILED`, `HOST_ERROR`; the page adds `TIMEOUT` (see below) and `NO_BRIDGE`.

## cc surfaces consumed
- `POST /api/exec` (form A: `project`, `worktree?`, `argv`, `env`, `stdinB64`, `encoding: base64`, `timeoutMs`, `maxOutputBytes`). cc refusals map in `src/cc/exec.js`.
- `GET /api/projects` (`name`, `path`, `worktrees[].worktreeName`/`worktreePath`/`branch`, placement fields).
- `GET /api/instances` (`sessionId`, `project`, `status`, `displayLabel`).
- Bridge (`window.ccBridge`, optional, `frontend/src/lib/ccBridge.ts`): `session` (the tie rule and the chip target; it carries no liveness or label), `onSession` (session changes), and `setChip` (a deadline of `SET_CHIP_TIMEOUT_MS` turns a missing reply into `TIMEOUT`). cc's `navigate` arrives as `popstate`.
- The `#open/file/` link form (emitted) and the legacy `#plugin/code-editor/` deep-link form (consumed), above.
- Manifest `handles`: one `{kind: "file", endpoint: "/cc/open-link"}` entry; cc's wire contract (query/open phases, `FileTarget`, reply shapes, `LINK_QUERY_TIMEOUT_MS`/`LINK_OPEN_TIMEOUT_MS`/`LINK_ROUTE_MAX` in its `src/links/handlers.ts`) is cc's `docs/plugins/manifest.md` → `handles`; this side is [File handler](#file-handler-handles) above.
- Manifest `conventions`: one `scope: "conductor"` entry (`code-links`, fragment `conventions/code-links.md` with a `<!-- cc:skill … -->` skill part), delivered by cc as conductor convention `code-editor/code-links` and skill `cc-conductor-code-editor:code-links`.
