// Gated (`CC_CHECKOUT=<code-conductor checkout> npm run test:cc`): cc's real open-link parsers read every link the fixture
// table and the emitter produce as exactly the place they mean, and refuse the rows the table says cc refuses.
import { fileKind } from 'cc-link-kinds'; // aliased to $CC_CHECKOUT/shared/linkKinds.ts by vitest.cc.config.ts
import { ccLinkIntent } from 'cc-route'; // aliased to $CC_CHECKOUT/web/src/state/route.ts
import { describe, expect, it } from 'vitest';
import { OPEN_LINK_FIXTURES } from '../test/ccLinkFixtures';
import { ccLink } from './ccLink';

/** cc's reading of a link: its intent, then the file kind's strict parse of the query. */
function ccParse(link: string) {
  const intent = ccLinkIntent(link);
  if (!intent || !('kind' in intent)) return { intent, parsed: null };
  return { intent, parsed: fileKind.parse(new URLSearchParams(intent.query)) };
}

describe('cc’s ccLinkIntent + fileKind.parse on the open-link table', () => {
  for (const f of OPEN_LINK_FIXTURES) {
    // Invariant: cc reads each link as exactly the recorded params (col/endCol absent), or refuses the rows recorded as refused.
    it(f.name, () => {
      const { intent, parsed } = ccParse(f.link);
      if (f.params === null) {
        expect(parsed === null || !parsed.ok).toBe(true);
        return;
      }
      expect(intent).toMatchObject({ verb: 'open', kind: 'file' });
      expect(parsed).toEqual({ ok: true, params: { ...f.params, col: null, endCol: null } });
    });
  }
});

describe('ccLink output under cc', () => {
  const places = [
    { project: 'app', worktree: null, path: 'src/a.ts' },
    { project: 'my app&x=1', worktree: 'w#1+ é', path: 'dir with space/(x)+%&=#.ts' },
  ];
  for (const place of places) {
    // Invariant: every link the emitter writes is a valid `#open/file/` link naming the place and range it was given.
    it(`${JSON.stringify(place)} parses ok`, () => {
      expect(ccParse(ccLink(place, { start: 2, end: 9 })).parsed).toEqual({ ok: true, params: { ...place, line: 2, endLine: 9, col: null, endCol: null } });
      expect(ccParse(ccLink(place, null)).parsed).toEqual({ ok: true, params: { ...place, line: null, endLine: null, col: null, endCol: null } });
    });
  }
});
