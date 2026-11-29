import { ccLink, type LineRange } from './ccLink';
import { CC_CHIP_TITLE_MAX, MAX_CHIP_SELECTION_CHARS } from './limits';
import { leaf } from './paths';
import type { ChipContent } from './ccBridge';

export type ChipInput = {
  /** The file's absolute path on its System. */
  abs: string;
  /** The file's path under the open root. */
  path: string;
  /** The selected lines; null for a whole-file chip. */
  range: LineRange | null;
  project: string;
  worktree: string | null;
  /** Exactly the selected text (a selection chip only). */
  selection?: string;
  /** The editor's language id for the file, the code fence's info string. */
  lang: string;
  /** The tab has unsaved changes, so the buffer may differ from the file on disk. */
  dirty: boolean;
};

export const DIRTY_NOTE = ' — the editor buffer has unsaved changes; line numbers refer to the buffer, not the file on disk';
export const FILE_DIRTY_NOTE = ' — the editor buffer has unsaved changes not yet on disk';

/** The absolute path of `path` under the root at `rootPath`. */
export const absPath = (rootPath: string, path: string) => `${rootPath.endsWith('/') ? rootPath.slice(0, -1) : rootPath}/${path}`;

const pct = (c: string) => `%${c.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0')}`;

/** Control characters percent-encoded, so text cannot start a new line or block. */
export const encodeControls = (text: string) => text.replace(/[\x00-\x1f\x7f]/g, pct);

/**
 * Untrusted text (a path, a project or worktree name) made inert inside one markdown line: ASCII punctuation other than
 * `/ . - :` is backslash-escaped (so `[`, `]`, `*`, `_` cannot open a link or emphasis), and control characters are
 * percent-encoded so it cannot start a new line or block.
 */
export function escapeInline(text: string): string {
  return encodeControls(text.replace(/[!-,;-@[-`{-~]/g, (c) => `\\${c}`));
}

/** A backtick fence longer than any backtick run in `text`, at least three. */
export function fenceFor(text: string): string {
  const longest = Math.max(0, ...(text.match(/`+/g) ?? []).map((r) => r.length));
  return '`'.repeat(Math.max(3, longest + 1));
}

/** The selection cut to MAX_CHIP_SELECTION_CHARS at a line boundary (a single overlong first line is cut inside it), with the marker naming the lines kept. */
export function truncateSelection(text: string, range: LineRange, max = MAX_CHIP_SELECTION_CHARS): { text: string; marker: string | null } {
  if (text.length <= max) return { text, marker: null };
  const lines = text.split('\n');
  const kept: string[] = [];
  let length = 0;
  for (const line of lines) {
    const add = (kept.length ? 1 : 0) + line.length;
    if (length + add > max) break;
    kept.push(line);
    length += add;
  }
  if (kept.length === 0) kept.push(lines[0].slice(0, max));
  const last = range.start + kept.length - 1;
  return { text: kept.join('\n'), marker: `[selection truncated: showing lines ${range.start}–${last} of ${range.start}–${range.end ?? range.start}]` };
}

/**
 * The chip title: the file's name, then `:start[-end]` for a selection. It is one line that cc's trim cannot empty, and at
 * most CC_CHIP_TITLE_MAX characters: a longer name is cut (whole code points) and ends in `…`, the line suffix kept.
 */
export function chipTitle(path: string, range: LineRange | null): string {
  let name = encodeControls(leaf(path));
  if (name.trim() === '') name = name.replace(/\s/g, (c) => encodeURIComponent(c).toUpperCase());
  const suffix = range ? `:${range.start}${range.end !== null ? `-${range.end}` : ''}` : '';
  if (name.length + suffix.length <= CC_CHIP_TITLE_MAX) return name + suffix;
  const budget = CC_CHIP_TITLE_MAX - suffix.length - 1;
  let cut = '';
  for (const ch of name) {
    if (cut.length + ch.length > budget) break;
    cut += ch;
  }
  return `${cut}…${suffix}`;
}

/** The context chip for a selection, or (null `range`) for a whole file: a linked reference with place, plus the fenced selection. */
export function buildChip(i: ChipInput): ChipContent {
  const place = `(project ${escapeInline(i.project)}${i.worktree ? `, worktree ${escapeInline(i.worktree)}` : ''})`;
  const title = chipTitle(i.path, i.range);
  if (!i.range) return { title, data: `[${escapeInline(i.abs)}](${ccLink(i.abs, null)}) ${place}${i.dirty ? FILE_DIRTY_NOTE : ''}` };
  const label = escapeInline(`${i.abs}:${i.range.start}${i.range.end !== null ? `-${i.range.end}` : ''}`);
  const { text, marker } = truncateSelection(i.selection ?? '', i.range);
  const fence = fenceFor(text);
  return {
    title,
    data: [
      `[${label}](${ccLink(i.abs, i.range)}) ${place}${i.dirty ? DIRTY_NOTE : ''}`,
      '',
      `${fence}${i.lang}`,
      text,
      fence,
      ...(marker ? [marker] : []),
    ].join('\n'),
  };
}
