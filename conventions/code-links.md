When you cite a code location to the user, write it as a markdown link, never inside backticks: `[<file>:<line>](http://cc.internal/#open/file/?path=<absolute path>&line=<n>&endLine=<m>)`, dropping `&endLine=<m>` for a single line.
<!-- cc:skill Code link details. Use before citing a path with any character other than letters, digits and /._-, a file in a worktree or in a project on a remote System, or a path outside cc's projects. -->
# Code links

## `path`
- The absolute path of the file in the checkout whose text you cite: a worker's worktree path for code on its branch, the project's path for the main checkout.
- Keep `A–Z a–z 0–9 / . _ -` raw. Percent-encode every other character as its UTF-8 bytes: space `%20`, `#` `%23`, `+` `%2B`, `%` `%25`, `&` `%26`, `=` `%3D`, `?` `%3F`, `(` `%28`, `)` `%29`, `é` `%C3%A9`.

## Projects on a remote System
- An absolute path resolves only on cc's own machine. For a project whose `list_projects` block names a `system`, name the checkout and give `path` relative to its root: `http://cc.internal/#open/file/?project=<project>&worktree=<worktree>&path=<relative path>&line=<n>`, dropping `&worktree=<worktree>` for the main checkout. Encode the names like `path`.

## Lines
- `line` is the 1-based first line.
- Add `endLine` only for more than one line: the last line, greater than `line`.

## Link text
- `<path relative to the project or worktree root>:<line>`, or `:<first>-<last>` for a range.
- Backslash-escape every ASCII punctuation character in it except `/ . - :`, `\` included, and percent-encode control characters (a newline is `%0A`).

## Shape
- The query goes after `#open/file/`, slash included, with only the parameters shown here, each once. Host exactly `cc.internal`, path `/`.

## Paths outside cc's projects
- Code Editor opens files only inside a cc project or worktree. Write any other path as plain code instead of a link.
