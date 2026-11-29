# Features

- **Entry points.** Plugin nav (root picker: a "Filter projects" box matching project name, workspace, worktree name and branch; projects grouped by workspace; worktrees behind a chevron with a "(main checkout)" row, pre-expanded when only a worktree matches or when the open root is one of its worktrees; the open root marked current; unreachable or unreadable projects listed disabled with their reason; the listing refreshed on every open; keyboard: Tab, Enter, Esc) and the project/worktree ⋮ menu items. The header shows the open root as text (`project` or `project / worktree`) plus a `system · remoteId` badge for non-local projects. The route is in the query string (see protocol).
- **Switching root** with unsaved buffers asks: Save all / Discard / Cancel (Cancel restores the URL).
- **Tree.** Lazy per folder; a Refresh button in the tree header re-lists every expanded folder; `.git` is never listed; gitignored entries hidden unless "Show ignored"; symlinks show a link icon and target kind; links pointing outside the root, into a `.git` directory, or broken are greyed, labelled and not openable. Names render as text only.
- **Editor.** Monaco tab per file, language from the file name, theme follows cc live. Binary files show a placeholder; files over `MAX_EDIT_BYTES` open read-only with a notice naming size and limit.
- **Save.** Ctrl/Cmd+S or the Save button. Closing a dirty tab asks Save / Discard / Cancel; `beforeunload` guards reload while any buffer is dirty.
- **Conflict.** A save refused because the file changed (or was deleted) on disk shows a bar: **View diff** (disk read-only vs live buffer), **Overwrite** (re-saves against the disk version you were shown; a further change conflicts again), **Reload** (replaces the buffer).
- **File operations.** New file/folder, Rename, Delete via right-click / long-press (context menu) or the per-row ⋮ button. Names are validated locally (no `/`, `.`, `..`, `.git`). Existing names are reported inline; nothing is overwritten. Open tabs follow renames and close on delete; Delete lists dirty tabs it would discard.
- **Search.** Query with Regex and Match case toggles, results grouped by file, capped (`MAX_SEARCH_RESULTS`) with a refine notice, engine label (`rg` or `git grep`). A result opens the file at its line, highlighted.
- **Quick open.** Ctrl/Cmd+P or button; fuzzy match over the project's file list (ignore rules applied, capped by `MAX_QUICKOPEN_FILES`).
- **Phone layout** (below Tailwind `md`). Files and Search open as sheets; icon buttons for Files, Search, Quick open, Save; per-row ⋮ always visible on touch; long-press opens the row menu; Monaco wraps lines, no minimap.
- **Unreachable System.** A listing failure (`SYSTEM_UNREACHABLE`, unknown project/worktree, cc unavailable) replaces the tree with an alert naming the root and a Retry.

## Opening a file from a session link

A link of the form in [protocol → Deep links](protocol.md#deep-links) in a session's reply opens Code Editor on that file, scrolled to the line or range, with the lines highlighted until the next edit or reveal.

- **Where it opens** is cc's rule: in the dock when a plugin is docked beside the session, else in the full plugin view in the same tab (Back returns to the conversation); a middle-click opens a new tab.
- **Which root:** the project or worktree whose path is the longest prefix of the link's absolute path, across every cc project and worktree. A worktree nested under its project's tree wins over the project, so a conductor's link into a worker's worktree opens in that worktree. Two roots with the identical path (projects on different Systems) resolve to cc's active session's place; otherwise the link does not resolve.
- **The open root** stays open: a link into it opens or activates the tab without reloading; other tabs and unsaved buffers stay. Following the same link again re-reveals.
- **Another root** goes through the root switch, so unsaved buffers ask Save all / Discard / Cancel first; Cancel drops the link.
- **No root contains the path** (or the path is not a clean absolute path): a text notice `No project contains <path>`; the open root is left alone. A file that does not exist shows the not-found refusal.
- **Standalone** (outside cc), a pasted `…/?ccPath=…&ccLine=…` URL opens and highlights the same way.

## Add to prompt (context chip)

Put the selection, or the whole file, on cc's active session as a context chip. The human then types their comment in cc's composer, and the composer's Send carries the chip. A new chip replaces the session's old one without asking.

- **Entry points, all labelled "Add to prompt":** the editor's context-menu action (keybinding Ctrl/Cmd+K Ctrl/Cmd+M), and a tab-bar button (icon only below the `sm` breakpoint) shown whenever a tab is active, of any kind, with or without a selection.
- **Selection vs whole file:** with a selection the chip is the selected lines (title `<file name>:<start>[-<end>]`, a linked reference, the fenced text); with none, or on a binary or diff tab, it is the file (title the file name, the linked reference only; the link has no line, so it opens the file with no reveal). Exact title and data: [protocol → Context chip](protocol.md#context-chip).
- **Target:** cc's active session only. The page looks it up through `GET api/sessions` on each session change cc reports, whenever the frame regains focus, and after a `SESSION_NOT_LIVE` refusal.
- **Disabled, with the reason as the button's title and as the action's status:** outside cc; a cc without chip support (update cc); cc reports no path for the project; no active session; the lookup still running; the active session not running (cc's read-only ended pane included). A failed lookup is logged and leaves the action enabled: cc's own answer decides, and success names the session `project / worktree`.
- **Feedback:** success shows `Added to <session label>`; a refusal shows an alert with a message per cc result code (`SESSION_NOT_LIVE`, `VIEW_ONLY`, `REQUEST_FAILED`, `HOST_ERROR`, `INVALID_ARGUMENT`; any other code is named). When cc does not answer within `SET_CHIP_TIMEOUT_MS` (`frontend/src/lib/limits.ts`) the alert says the chip may or may not have been added. One call runs at a time; the button reads "Adding…" meanwhile.
- **Truncation:** a selection over `MAX_CHIP_SELECTION_CHARS` is cut at a line boundary and followed by a marker naming the lines kept.
- **Unsaved buffer:** the data notes it (for a selection, that its line numbers refer to the buffer, not the file on disk).
- **Lines:** the selection's first to last line; a selection ending at column 1 does not count that last line.
- Session labels and the reference render as text only.

## Session link convention

The plugin teaches the conductor to write these links: `conductor.plugin.json` contributes the conductor convention **Code Editor links** (`code-editor/code-links`, text in `conventions/code-links.md`).

- **On by default** while the plugin is enabled; switch it off under **Settings → Conventions → Conductor**. Disabling the plugin drops it.
- **Needs a cc whose transcript links open `#plugin/code-editor/?…` deep links** (cc's `viewLinkHash`). On an older cc, switch the convention off under Settings → Conventions → Conductor, or the conductor writes dead links.
- **Takes effect** on the next conductor spawn or context refresh.
- **Two parts:** a one-sentence instruction with the link template, composed into the conductor's system prompt; the details (encoding, which path, ranges, link text, unmatched paths) as the skill `cc-conductor-code-editor:code-links`.
- **Conductor only:** no project or workspace convention, so workers are not told to write links.
- The link format is specified in [protocol → Deep links](protocol.md#deep-links). The convention's skill restates its encoding for the model; `frontend/src/lib/codeLinksConvention.test.ts` keeps the two in step with `encodeCcPath`.
