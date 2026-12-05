import { describe, expect, it } from 'vitest';
import { OPEN_LINK_FIXTURES, type OpenLinkParams } from '@/test/ccLinkFixtures';
import { ccLink, encodeLinkParam, OPEN_FILE_LINK_BASE } from './ccLink';

const PREFIX = '#open/file/?';
const num = (v: string | null) => (v === null ? null : Number(v));

/** What an open link names, read as cc reads it: the URL's fragment, then the form-urlencoded query after `#open/file/?`. */
function decode(link: string): OpenLinkParams {
  const hash = new URL(link).hash;
  if (!hash.startsWith(PREFIX)) throw new Error(`not an open-file link: ${link}`);
  const q = new URLSearchParams(hash.slice(PREFIX.length));
  return { project: q.get('project'), worktree: q.get('worktree'), path: q.get('path') ?? '', line: num(q.get('line')), endLine: num(q.get('endLine')) };
}

describe('open link decoding', () => {
  for (const f of OPEN_LINK_FIXTURES.filter((x) => x.params !== null)) {
    // Invariant: a link as the convention teaches it names exactly the fixture's params (or, on a failure row, the documented loss).
    it(`${f.name}: decodes to the fixture’s params`, () => {
      expect(decode(f.link)).toEqual(f.params);
    });
  }
});

describe('ccLink', () => {
  for (const f of OPEN_LINK_FIXTURES.filter((x) => !x.failure)) {
    const p = f.params!;
    // The row's path as a checkout-relative place (the chip always names its checkout).
    const place = { project: p.project ?? 'app', worktree: p.worktree, path: p.project === null ? p.path.slice(1) : p.path };
    // Invariant: the emitter round-trips every place the table covers, with a range or (null) with no line at all.
    it(`${f.name}: ccLink round-trips the place`, () => {
      expect(decode(ccLink(place, { start: 3, end: 5 }))).toEqual({ ...place, line: 3, endLine: 5 });
      expect(decode(ccLink(place, { start: 3, end: null }))).toEqual({ ...place, line: 3, endLine: null });
      expect(decode(ccLink(place, null))).toEqual({ ...place, line: null, endLine: null });
    });
  }

  // Invariant: project and worktree names are encoded like the path, so hostile names round-trip too; a main checkout has no worktree param.
  it('round-trips hostile project and worktree names, and omits the worktree for a main checkout', () => {
    const place = { project: 'my app&x=1', worktree: 'w#1+ é', path: 'a b/c.ts' };
    expect(decode(ccLink(place, null))).toEqual({ ...place, line: null, endLine: null });
    const main = ccLink({ project: 'app', worktree: null, path: 'a.ts' }, { start: 1, end: null });
    expect(main).toBe(`${OPEN_FILE_LINK_BASE}?project=app&path=a.ts&line=1`);
  });

  // Invariant: the encoder leaves letters, digits and / . _ - raw and percent-encodes every other character's UTF-8 bytes.
  it('encodeLinkParam keeps [A-Za-z0-9/._-] raw and encodes the rest', () => {
    expect(encodeLinkParam('/srv/app_1/src-x/a.ts')).toBe('/srv/app_1/src-x/a.ts');
    expect(encodeLinkParam("/a b#c+d%e&f=g(h)i?j'k*l!m~n")).toBe('/a%20b%23c%2Bd%25e%26f%3Dg%28h%29i%3Fj%27k%2Al%21m%7En');
    expect(encodeLinkParam('/café')).toBe('/caf%C3%A9');
  });
});
