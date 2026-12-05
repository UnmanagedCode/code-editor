import { describe, expect, it } from 'vitest';
import { LEGACY_LINK_FIXTURES } from '@/test/ccLinkFixtures';
import { parseSearch } from './route';

/** What Code Editor reads when cc opens `hash`: cc frames `/plugins/code-editor/` + the subpath, and the page parses its search. */
function readFromHash(hash: string) {
  const subpath = hash.slice('#plugin/code-editor/'.length);
  const frame = new URL(`/plugins/code-editor/${subpath}`, 'http://127.0.0.1:8787/');
  const { cc } = parseSearch(frame.search);
  if (cc?.kind !== 'path') return { path: null, line: null, endLine: null };
  return { path: cc.path, line: cc.range?.start ?? null, endLine: cc.range?.end ?? null };
}
/** The fragment the browser's URL parser gives a link (cc's viewLinkHash returns it unchanged when it accepts the link). */
const fragmentOf = (link: string) => new URL(link).hash;

describe('legacy deep link decoding', () => {
  for (const f of LEGACY_LINK_FIXTURES.filter((x) => x.hash !== null)) {
    // Invariant: a legacy link as a session wrote it reaches the editor as exactly this path and range (or, on a failure row, the documented loss).
    it(`${f.name}: the frame reads the fixture’s path and lines`, () => {
      expect(fragmentOf(f.link)).toBe(f.hash);
      expect(readFromHash(f.hash!)).toEqual({ path: f.path, line: f.line, endLine: f.endLine });
    });
  }
});
