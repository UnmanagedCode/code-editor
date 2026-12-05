// Gated (`CC_CHECKOUT=<code-conductor checkout> npm run test:cc`): cc's own chip validator and block parser accept what
// `buildChip` produces, its open-link parser reads each chip's link as the chip's place, and the title cap Code Editor
// trims to is cc's.
import { composeChipMessage, parseLeadingChip } from 'cc-chip-block'; // aliased to $CC_CHECKOUT/shared/contextChip.ts by vitest.cc.config.ts
import { CHIP_TITLE_MAX, validateChipInput } from 'cc-context-chip'; // aliased to $CC_CHECKOUT/src/contextChip.ts
import { fileKind } from 'cc-link-kinds'; // aliased to $CC_CHECKOUT/shared/linkKinds.ts
import { ccLinkIntent } from 'cc-route'; // aliased to $CC_CHECKOUT/web/src/state/route.ts
import { describe, expect, it } from 'vitest';
import { buildChip } from './chipContext';
import { CC_CHIP_TITLE_MAX } from './limits';

const base = { project: 'app', worktree: 'w1', lang: 'typescript', dirty: false };
const adversarialInputs = [
  ['a 300-character astral name with newlines and a long range', { ...base, abs: '/srv/a', path: `d/${'😀\n'.repeat(150)}`, range: { start: 1234567, end: 7654321 }, selection: 'x' }],
  ['a whitespace-only name', { ...base, abs: '/srv/a', path: 'd/   ', range: null }],
  ['a 2 MB selection', { ...base, abs: '/srv/a.ts', path: 'a.ts', range: { start: 1, end: 60000 }, selection: 'line of text\n'.repeat(160_000) }],
  ['a 4096-character path full of escapes', { ...base, abs: `/${'[*_` #%&'.repeat(512)}`, path: `${'[*_` #%&'.repeat(512)}`, range: { start: 2, end: null }, selection: '```\nx\n```' }],
] as const;
const adversarial = adversarialInputs.map(([name, input]) => [name, buildChip(input)] as const);

describe('Code Editor chips against cc', () => {
  // Invariant: the title cap Code Editor trims to is cc's own.
  it('CC_CHIP_TITLE_MAX equals cc’s CHIP_TITLE_MAX', () => {
    expect(CC_CHIP_TITLE_MAX).toBe(CHIP_TITLE_MAX);
  });

  for (const [name, chip] of adversarial) {
    // Invariant: cc's validator accepts the chip (one non-blank line within the caps) and keeps it unchanged.
    it(`cc accepts ${name}`, () => {
      expect(validateChipInput(chip)).toEqual({ title: chip.title.trim(), data: chip.data });
    });
  }

  // Invariant: cc recognises the chip it composed from ours as a chip: the same title and data come back, then the typed text.
  it('cc’s parseLeadingChip gives back our title and data', () => {
    const chip = buildChip({ ...base, abs: '/srv/a.ts', path: 'a.ts', range: { start: 2, end: 3 }, selection: '```js\nx\n```' });
    expect(parseLeadingChip(composeChipMessage(chip, 'typed'))).toEqual({ ...chip, rest: 'typed' });
  });

  for (const [name, input] of adversarialInputs) {
    // Invariant: cc's own open-link parser reads the chip's link as exactly the chip's project, worktree, path and range.
    it(`cc reads the link of ${name} as its place and range`, () => {
      const link = /\]\((http:\/\/cc\.internal\/[^)\s]*)\)/.exec(buildChip(input).data.split('\n')[0])![1];
      const intent = ccLinkIntent(link);
      expect(intent).toMatchObject({ verb: 'open', kind: 'file' });
      const parsed = fileKind.parse(new URLSearchParams((intent as { query: string }).query));
      expect(parsed).toEqual({
        ok: true,
        params: { project: input.project, worktree: input.worktree, path: input.path, line: input.range?.start ?? null, endLine: input.range?.end ?? null, col: null, endCol: null },
      });
    });
  }
});
