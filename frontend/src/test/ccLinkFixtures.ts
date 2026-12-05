// Link tables shared by the always-on decoder tests and the gated tests against cc's real link parsers.
// - LEGACY_LINK_FIXTURES: `#plugin/code-editor/?ccPath=…` deep links (still opened, no longer emitted). `hash` is what cc's
//   viewLinkHash accepts the link as (the WHATWG URL's fragment), or null when cc refuses it; `path`/`line`/`endLine` are
//   what Code Editor then reads from the frame URL cc builds from that hash. Used by state/ccLink.test.ts and .cc.test.ts.
// - OPEN_LINK_FIXTURES: `#open/file/?…` links as the conductor convention and the context chip write them. `params` is
//   what cc's ccLinkIntent + fileKind.parse read from the link, or null when cc refuses it. Used by lib/ccLink.test.ts
//   and .cc.test.ts.

export type CcLinkFixture = {
  name: string;
  link: string;
  hash: string | null;
  /** Null on a refused row, and where the link loses the path (a documented failure). */
  path: string | null;
  line: number | null;
  endLine: number | null;
  /** True on a row that documents what goes wrong when a path character is written raw. */
  failure?: true;
};

const B = 'http://cc.internal/#plugin/code-editor/';
const H = '#plugin/code-editor/';

export const LEGACY_LINK_FIXTURES: CcLinkFixture[] = [
  { name: 'a plain path', link: `${B}?ccPath=/srv/app/src/app.ts&ccLine=12`, hash: `${H}?ccPath=/srv/app/src/app.ts&ccLine=12`, path: '/srv/app/src/app.ts', line: 12, endLine: null },
  { name: 'a path with no line (a whole-file link: opens the file, no reveal)', link: `${B}?ccPath=/srv/app/src/app.ts`, hash: `${H}?ccPath=/srv/app/src/app.ts`, path: '/srv/app/src/app.ts', line: null, endLine: null },
  { name: 'a range', link: `${B}?ccPath=/srv/app/src/app.ts&ccLine=12&ccEndLine=18`, hash: `${H}?ccPath=/srv/app/src/app.ts&ccLine=12&ccEndLine=18`, path: '/srv/app/src/app.ts', line: 12, endLine: 18 },
  { name: 'a space as %20', link: `${B}?ccPath=/srv/my%20app/a.ts&ccLine=1`, hash: `${H}?ccPath=/srv/my%20app/a.ts&ccLine=1`, path: '/srv/my app/a.ts', line: 1, endLine: null },
  { name: '# as %23', link: `${B}?ccPath=/srv/a%23b.ts&ccLine=3`, hash: `${H}?ccPath=/srv/a%23b.ts&ccLine=3`, path: '/srv/a#b.ts', line: 3, endLine: null },
  { name: '+ as %2B', link: `${B}?ccPath=/srv/c%2B%2B/x.cc&ccLine=4`, hash: `${H}?ccPath=/srv/c%2B%2B/x.cc&ccLine=4`, path: '/srv/c++/x.cc', line: 4, endLine: null },
  { name: '% as %25', link: `${B}?ccPath=/srv/100%25/x.md&ccLine=5`, hash: `${H}?ccPath=/srv/100%25/x.md&ccLine=5`, path: '/srv/100%/x.md', line: 5, endLine: null },
  { name: '& and = as %26 %3D', link: `${B}?ccPath=/srv/a%26b%3Dc.ts&ccLine=6`, hash: `${H}?ccPath=/srv/a%26b%3Dc.ts&ccLine=6`, path: '/srv/a&b=c.ts', line: 6, endLine: null },
  { name: 'parentheses as %28 %29', link: `${B}?ccPath=/srv/f%281%29.ts&ccLine=7`, hash: `${H}?ccPath=/srv/f%281%29.ts&ccLine=7`, path: '/srv/f(1).ts', line: 7, endLine: null },
  { name: 'slashes as %2F', link: `${B}?ccPath=%2Fsrv%2Fapp%2Fa.ts&ccLine=8`, hash: `${H}?ccPath=%2Fsrv%2Fapp%2Fa.ts&ccLine=8`, path: '/srv/app/a.ts', line: 8, endLine: null },
  { name: 'raw non-ASCII', link: `${B}?ccPath=/srv/café.ts&ccLine=9`, hash: `${H}?ccPath=/srv/caf%C3%A9.ts&ccLine=9`, path: '/srv/café.ts', line: 9, endLine: null },
  { name: 'a raw ? inside the fragment', link: `${B}?ccPath=/srv/a?b.ts&ccLine=2`, hash: `${H}?ccPath=/srv/a?b.ts&ccLine=2`, path: '/srv/a?b.ts', line: 2, endLine: null },
  { name: 'a raw # truncates ccPath (it becomes the frame’s own hash)', link: `${B}?ccPath=/srv/a#b.ts&ccLine=3`, hash: `${H}?ccPath=/srv/a#b.ts&ccLine=3`, path: '/srv/a', line: null, endLine: null, failure: true },
  { name: 'a raw + decodes as a space', link: `${B}?ccPath=/srv/c++/x.cc&ccLine=4`, hash: `${H}?ccPath=/srv/c++/x.cc&ccLine=4`, path: '/srv/c  /x.cc', line: 4, endLine: null, failure: true },
  { name: 'a query before the fragment is refused', link: `http://cc.internal/?ccPath=/srv/a.ts#plugin/code-editor/`, hash: null, path: null, line: null, endLine: null, failure: true },
];

export type OpenLinkParams = { project: string | null; worktree: string | null; path: string; line: number | null; endLine: number | null };

export type OpenLinkFixture = {
  name: string;
  link: string;
  /** Null on a row cc refuses. */
  params: OpenLinkParams | null;
  /** True on a row that documents what goes wrong when a character is written raw. */
  failure?: true;
};

const O = 'http://cc.internal/#open/file/';
const abs = (path: string, line: number | null = null, endLine: number | null = null): OpenLinkParams => ({ project: null, worktree: null, path, line, endLine });

export const OPEN_LINK_FIXTURES: OpenLinkFixture[] = [
  { name: 'an absolute path and a line', link: `${O}?path=/srv/app/src/app.ts&line=12`, params: abs('/srv/app/src/app.ts', 12) },
  { name: 'a range', link: `${O}?path=/srv/app/src/app.ts&line=12&endLine=18`, params: abs('/srv/app/src/app.ts', 12, 18) },
  { name: 'a whole file (no line)', link: `${O}?path=/srv/app/src/app.ts`, params: abs('/srv/app/src/app.ts') },
  { name: 'a project, a worktree and a relative path', link: `${O}?project=app&worktree=w1&path=src/app.ts&line=3`, params: { project: 'app', worktree: 'w1', path: 'src/app.ts', line: 3, endLine: null } },
  { name: 'space # + % & = ( ) percent-encoded', link: `${O}?path=/srv/my%20app/a%23b%2Bc%25d%26e%3Df%28g%29.ts&line=1`, params: abs('/srv/my app/a#b+c%d&e=f(g).ts', 1) },
  { name: 'raw non-ASCII', link: `${O}?path=/srv/café.ts&line=9`, params: abs('/srv/café.ts', 9) },
  { name: 'a raw + decodes as a space', link: `${O}?path=/srv/c++/x.cc&line=4`, params: abs('/srv/c  /x.cc', 4), failure: true },
  { name: 'a raw & splits the query: an unknown parameter is refused', link: `${O}?path=/srv/a&b.ts&line=6`, params: null, failure: true },
  { name: 'a query before the fragment is refused', link: 'http://cc.internal/?path=/srv/a.ts#open/file/', params: null, failure: true },
];
