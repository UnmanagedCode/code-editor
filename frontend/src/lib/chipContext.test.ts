import { describe, expect, it } from 'vitest';
import { parseSearch } from '@/state/route';
import { buildChip, chipTitle, DIRTY_NOTE, escapeInline, fenceFor, FILE_DIRTY_NOTE, truncateSelection } from './chipContext';
import { CC_CHIP_TITLE_MAX } from './limits';

type Args = Parameters<typeof buildChip>[0];
const selectionArgs = (over: Partial<Args> = {}): Args => ({
  abs: '/srv/app/src/app.ts', path: 'src/app.ts', range: { start: 12, end: 18 }, project: 'app', worktree: 'w1',
  selection: 'const x = cache.get(k);', lang: 'typescript', dirty: false, ...over,
});
const fileArgs = (over: Partial<Args> = {}): Args => ({ ...selectionArgs({ range: null, selection: undefined }), ...over });
const LINK = 'http://cc.internal/#plugin/code-editor/?ccPath=/srv/app/src/app.ts';

/** The deep link inside the data's first line, decoded the way the editor reads it after cc opens it. */
const linkOf = (data: string) => {
  const m = /\]\((http:\/\/cc\.internal\/#plugin\/code-editor\/[^)\s]*)\)/.exec(data.split('\n')[0]);
  if (!m) throw new Error('no link');
  const frame = new URL(`/plugins/code-editor/${new URL(m[1]).hash.slice('#plugin/code-editor/'.length)}`, 'http://h/');
  return parseSearch(frame.search).cc;
};
const loneSurrogate = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;

describe('buildChip', () => {
  // Invariant: a selection chip's data is exactly the linked reference with place, a blank line, then the language-fenced selection.
  it('builds the exact selection chip', () => {
    expect(buildChip(selectionArgs())).toEqual({
      title: 'app.ts:12-18',
      data: [`[/srv/app/src/app.ts:12-18](${LINK}&ccLine=12&ccEndLine=18) (project app, worktree w1)`, '', '```typescript', 'const x = cache.get(k);', '```'].join('\n'),
    });
  });

  // Invariant: a whole-file chip's data is exactly the linked reference with place: its link has no ccLine, and there is no fence or file content.
  it('builds the exact whole-file chip', () => {
    const chip = buildChip(fileArgs());
    expect(chip.title).toBe('app.ts');
    expect(chip.data).toBe(`[/srv/app/src/app.ts](${LINK}) (project app, worktree w1)`);
  });

  // Invariant: a selection title is name:start[-end], a whole-file title is the name; a main checkout has no worktree clause and a single line has no end.
  it('titles and places follow the selection, worktree and single-line rules', () => {
    expect(chipTitle('src/app.ts', { start: 3, end: null })).toBe('app.ts:3');
    expect(chipTitle('src/app.ts', { start: 3, end: 5 })).toBe('app.ts:3-5');
    expect(chipTitle('src/app.ts', null)).toBe('app.ts');
    expect(buildChip(selectionArgs({ worktree: null, range: { start: 3, end: null } })).data.split('\n')[0])
      .toBe(`[/srv/app/src/app.ts:3](${LINK}&ccLine=3) (project app)`);
  });

  // Invariant: the link opens the selection's own path and lines (or the path with no range for a whole file), whatever characters the path holds.
  it('the link round-trips to the path and lines', () => {
    const abs = '/srv/my app/[x]*_#+%&=(1)/café.ts';
    expect(linkOf(buildChip(selectionArgs({ abs })).data)).toEqual({ kind: 'path', path: abs, range: { start: 12, end: 18 }, invalid: false });
    expect(linkOf(buildChip(fileArgs({ abs })).data)).toEqual({ kind: 'path', path: abs, range: null, invalid: false });
  });

  // Invariant: markdown punctuation in the label is escaped and control characters are percent-encoded.
  it('escapes markdown punctuation and control characters in the label', () => {
    expect(escapeInline('/a/[b]*c_d`e<f>.ts:1-2')).toBe('/a/\\[b\\]\\*c\\_d\\`e\\<f\\>.ts:1-2');
    expect(escapeInline('/a\nb')).toBe('/a%0Ab');
    const first = buildChip(selectionArgs({ abs: '/srv/[x]/__init__.py' })).data.split('\n')[0];
    expect(first.startsWith('[/srv/\\[x\\]/\\_\\_init\\_\\_.py:12-18](')).toBe(true);
  });

  // Invariant: project and worktree names are untrusted: they cannot break the first line or inject markdown into the session.
  it('escapes the project and worktree names', () => {
    const data = buildChip(selectionArgs({ project: 'app\n\n[click](http://evil.example/)', worktree: 'w_*1*\r\n# hi' })).data;
    const lines = data.split('\n');
    expect(lines[0].endsWith('(project app%0A%0A\\[click\\]\\(http://evil.example/\\), worktree w\\_\\*1\\*%0D%0A\\# hi)')).toBe(true);
    expect(lines[1]).toBe('');
    expect(data.match(/\]\(/g)).toHaveLength(1);
  });

  // Invariant: a title is always one line (control characters are percent-encoded) and non-blank after trim, even for a whitespace-only name.
  it('a title is one non-blank line', () => {
    expect(chipTitle('a/b\nc\rd.ts', { start: 1, end: null })).toBe('b%0Ac%0Dd.ts:1');
    expect(chipTitle('a/ ', null)).toBe('%20');
    expect(chipTitle('a/\u00a0 ', null)).toBe('%C2%A0%20');
    expect(chipTitle('a/\n', null).trim()).not.toBe('');
  });

  // Invariant: a title over cc's cap is cut inside the name: it fits, keeps the :start-end suffix, and holds no lone surrogate.
  it('a long title is cut in the name, keeping the line suffix', () => {
    const name = '😀'.repeat(300);
    const title = chipTitle(`d/${name}`, { start: 12, end: 18 });
    expect(title.length).toBeLessThanOrEqual(CC_CHIP_TITLE_MAX);
    expect(title.endsWith('…:12-18')).toBe(true);
    expect(loneSurrogate.test(title)).toBe(false);
    expect(title.length).toBeGreaterThan(CC_CHIP_TITLE_MAX - 3); // cut no more than the fit requires
    const exact = 'x'.repeat(CC_CHIP_TITLE_MAX);
    expect(chipTitle(`d/${exact}`, null)).toBe(exact);
  });

  // Invariant: the code fence is longer than any backtick run in the selection, so the selection cannot close it.
  it('the fence outgrows an embedded fence', () => {
    expect(fenceFor('no ticks')).toBe('```');
    expect(fenceFor('a ```` b ` c')).toBe('`````');
    const data = buildChip(selectionArgs({ selection: '```js\nx\n```' })).data;
    expect(data.split('\n').slice(-5)).toEqual(['````typescript', '```js', 'x', '```', '````']);
  });

  // Invariant: the unsaved-buffer note appears exactly when the tab is dirty, the selection's or the whole file's own wording.
  it('adds the matching dirty note only when dirty', () => {
    expect(buildChip(selectionArgs({ dirty: true })).data.split('\n')[0].endsWith(`(project app, worktree w1)${DIRTY_NOTE}`)).toBe(true);
    expect(buildChip(selectionArgs()).data.includes(DIRTY_NOTE)).toBe(false);
    expect(buildChip(fileArgs({ dirty: true })).data.endsWith(`(project app, worktree w1)${FILE_DIRTY_NOTE}`)).toBe(true);
    expect(buildChip(fileArgs()).data.includes(FILE_DIRTY_NOTE)).toBe(false);
  });

  // Invariant: an overlong selection is cut at a line boundary with a marker naming the lines kept, and the data stays under cc's 256K cap.
  it('truncates at a line boundary with a marker', () => {
    expect(truncateSelection('aaaa\nbbbb\ncccc\ndddd', { start: 10, end: 13 }, 12))
      .toEqual({ text: 'aaaa\nbbbb', marker: '[selection truncated: showing lines 10–11 of 10–13]' });
    expect(truncateSelection('short', { start: 1, end: null }, 12)).toEqual({ text: 'short', marker: null });
    expect(truncateSelection('x'.repeat(20), { start: 4, end: null }, 5)).toEqual({ text: 'xxxxx', marker: '[selection truncated: showing lines 4–4 of 4–4]' });
    const data = buildChip(selectionArgs({ selection: 'y'.repeat(30_000) + '\nz' })).data;
    expect(data.endsWith('```\n[selection truncated: showing lines 12–12 of 12–18]')).toBe(true);
    expect(buildChip(selectionArgs({ selection: 'y\n'.repeat(1_000_000) })).data.length).toBeLessThan(256 * 1024);
  });
});
