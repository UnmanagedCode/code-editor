// Gated (`CC_CHECKOUT=<code-conductor checkout> npm run test:cc`): cc's real viewLinkHash accepts exactly the hashes the
// legacy fixture table records, and the `#plugin/code-editor` hash an open reply's route becomes, which the page reads back.
import { viewLinkHash } from 'cc-route'; // aliased to $CC_CHECKOUT/web/src/state/route.ts by vitest.cc.config.ts
import { describe, expect, it } from 'vitest';
import { routeForTarget } from '../../../src/links/openFile.js';
import { LEGACY_LINK_FIXTURES } from '../test/ccLinkFixtures';
import { parseSearch } from './route';

describe('cc’s viewLinkHash on the legacy deep-link table', () => {
  for (const f of LEGACY_LINK_FIXTURES) {
    // Invariant: cc turns each link into exactly the recorded hash (or refuses it), so the decoder test's input is cc's own output.
    it(`${f.name}`, () => {
      expect(viewLinkHash(f.link)).toBe(f.hash);
    });
  }
});

describe('the open route under cc’s viewLinkHash', () => {
  const target = (over: object) => ({
    project: 'app', worktree: null, system: 'local', remoteId: null, root: '/srv/app', path: 'src/a.ts', absPath: '/srv/app/src/a.ts',
    line: null, endLine: null, col: null, endCol: null, ...over,
  });
  const cases = [
    { name: 'a main-checkout file, no line', t: target({}), cc: { kind: 'place', project: 'app', worktree: null, file: 'src/a.ts', range: null } },
    { name: 'a worktree file with a range', t: target({ worktree: 'w1', line: 4, endLine: 9 }), cc: { kind: 'place', project: 'app', worktree: 'w1', file: 'src/a.ts', range: { start: 4, end: 9 } } },
    {
      name: 'hostile names and path',
      t: target({ project: 'my app&x=1', worktree: 'w#1+ é', path: 'a b/#+&=%/(é).ts', line: 2 }),
      cc: { kind: 'place', project: 'my app&x=1', worktree: 'w#1+ é', file: 'a b/#+&=%/(é).ts', range: { start: 2, end: null } },
    },
  ];
  for (const c of cases) {
    // Invariant: cc's client accepts the hash an open reply's route becomes, and the page framed from it reads back cc's resolved place and range.
    it(c.name, () => {
      const { route } = routeForTarget(c.t) as { route: string };
      const hash = `#plugin/code-editor${route}`;
      expect(viewLinkHash(`http://cc.internal/${hash}`)).toBe(hash);
      const frame = new URL(`/plugins/code-editor${route}`, 'http://127.0.0.1:8787/');
      expect(parseSearch(frame.search).cc).toEqual(c.cc);
    });
  }
});
