# Code Editor

A code-conductor (cc) plugin to browse, view, edit and search the files of any cc project or worktree from the cc UI, on desktop and on a phone, without a worker or a terminal. Local and remote-System projects behave the same.

## Using it

- Open it from cc's plugin nav, or from a project's or worktree's ⋮ menu ("Edit files").
- File tree, Monaco editor with tabs, Ctrl/Cmd+S save, create/rename/delete, search across files, Ctrl/Cmd+P quick open. Details: [docs/features.md](docs/features.md).
- Saves are conditional: a file a worker changed since you opened it is a conflict (view diff / overwrite / reload), never silently overwritten.
- Session links: a `file:line` link in a session's reply opens the file at the highlighted range, in the right project or worktree; select code (or nothing, for the whole file) and **Add to prompt** to put it as a context chip on cc's active session. The plugin's conductor convention teaches the conductor to write these links: [docs/features.md → Session link convention](docs/features.md#session-link-convention).

## Stack and layout

Node ≥ 24, Express backend (`server.js`, `src/`), React 19 + Vite + Tailwind + radix-ui frontend (`frontend/`) with Monaco bundled locally.

```
conductor.plugin.json   manifest (keepAlive, project + worktree menu items, conductor convention)
conventions/            convention fragments the manifest contributes
server.js, src/         backend: app.js (wiring), http/ (security, static), cc/ (exec client), fs/ (ops.sh helper), links/ (cc file-link handler, openFile.js), routes/
frontend/src/           editor/ (Monaco host), lib/ (helpers, API client), state/, components/
tests/                  node --test, with a fake cc
harness/playwright/     visual harness
docs/                   features, protocol, architecture
```

All file I/O is `POST $CONDUCTOR_URL/api/exec` running one POSIX `sh` helper (`src/fs/ops.sh`) on the project's own System; the backend never reads project paths itself. See [docs/architecture.md](docs/architecture.md).

## Run, test

- `npm install` builds `frontend/dist` (the `prepare` script). `npm start` listens on `127.0.0.1:$PORT` (default in `server.js`). It needs `CONDUCTOR_URL`: unset, the server still starts but every file operation fails with `CONDUCTOR_UNAVAILABLE` (`src/cc/fetch.js`).
- `npm run dev` serves the UI with Vite and proxies `/api` to `$PLUGIN_BACKEND` (default `http://127.0.0.1:7710`), so run `npm start` alongside it.
- `npm test` (backend `node --test` + Vitest), `npm run typecheck`.
- `CC_CHECKOUT=<code-conductor checkout> npm run test:cc` checks the deep-link encoding, the convention fragment and the manifest against cc's real code (not part of `npm test`).
- `CC_PROJECTS_ROOT=<projects root> npm run harness` runs the Playwright scenarios against a fake cc; screenshots land in `harness/playwright/out/`.
- Caps and timeouts are named constants: the backend's in `src/limits.js`, the UI-only ones in `frontend/src/lib/limits.ts`.

## Known limitations

- A save stages the new content first, then hashes and renames back to back on the target; a writer landing in the gap between that hash and the rename is still overwritten.
- Confinement refuses any `.git` component (any letter case) of a resolved path, covering request-borne tricks and symlinks that already exist; it does not stop a process racing the filesystem between resolution and the operation.
- Mixed line endings are normalised by Monaco; only UTF-8 files open as text.
- Regex dialect depends on the engine shown in the search panel (ripgrep, or `git grep -E` which needs a git work tree).
- Changes on disk are detected only at save, not live.
- Unsaved buffers are lost if cc evicts the page (plugin restart/update/disable).
- iOS Safari editing is limited; the phone layout is verified in Chromium mobile emulation. Windows is untested.
- The remote path is covered by the fake cc's provider emulation only.
