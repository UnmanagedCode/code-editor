Checking a line that a reply mentions usually means leaving cc for another program. This plugin opens that file inside cc instead, with the lines highlighted. Dock it to keep the chat beside it.

![Example: a cc reply links lines 14 to 17; the editor beside the chat shows them highlighted.](images/from-chat.light.webp)

## Search the whole project

Find where something is used without asking an agent. Search lists up to 500 matches, grouped by file. Click a match to open the file at that line.

![Example: a search for "quantity" lists 17 matches in 7 files, beside an open file.](images/search.light.webp)

## Keep a save from overwriting a change

An agent may edit a file while you have it open. Then your save is refused. Choose View diff to see the changes. Overwrite keeps your version. Reload drops your edits.

![Example: a refused save, with one merged diff and the buttons Refresh diff, Overwrite and Reload.](images/changed-on-disk.light.webp)

## Read code on a phone

Check what an agent wrote while away from your desk. The editor fills the whole phone screen.

![Example: a source file filling a phone screen.](images/file-phone.light.webp)

## What it adds to cc

- An **Editor** page with a file tree, open files in tabs, and a search panel.
- **Edit files** in the menu of each project and each worktree.
- **Add to prompt** sends the selected code to cc's active session as a context chip, a small attachment. With no selection, it sends only a reference to the file.
- The **Code Editor links** convention teaches the conductor, the Claude session that coordinates your workers, to write file links that open here.

## Good to know

- File actions need GNU tools, which most Linux systems have. A project on a Mac or on Alpine Linux may fail on them.
- Unsaved edits live only in the open page. They are lost when the plugin restarts or is updated.
- Delete is permanent. There is no trash, and deleting a folder deletes everything in it.
- The check for changes on disk runs only when you save. A change that lands just before the write can still be overwritten.
- cc has no sign-in, and neither does this plugin: anyone who can open cc can read, change, create, rename and delete files in every project and worktree it lists.
- Files in `.git` folders cannot be opened or changed.
