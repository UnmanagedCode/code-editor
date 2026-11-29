import { afterEach, describe, expect, it, vi } from 'vitest';
import { chipUnavailableReason, setChipWithin } from './ccBridge';

const win = window as unknown as { ccBridge?: { setChip?: unknown } };
afterEach(() => { delete win.ccBridge; vi.useRealTimers(); });
const chip = { title: 'a.ts:1', data: 'd' };

describe('setChipWithin', () => {
  // Invariant: the bridge receives exactly (sessionId, {title, data}), and its {ok} / {ok:false, code} answers pass through.
  it('passes the chip through and relays the result', async () => {
    const setChip = vi.fn(async () => ({ ok: true }));
    win.ccBridge = { setChip };
    await expect(setChipWithin('s1', chip, 50)).resolves.toEqual({ ok: true });
    expect(setChip).toHaveBeenCalledWith('s1', chip);
    setChip.mockResolvedValueOnce({ ok: false, code: 'VIEW_ONLY' } as never);
    await expect(setChipWithin('s1', chip, 50)).resolves.toEqual({ ok: false, code: 'VIEW_ONLY' });
  });

  // Invariant: a bridge that never answers resolves as TIMEOUT at the deadline instead of hanging the caller.
  it('resolves TIMEOUT when cc does not answer in time', async () => {
    vi.useFakeTimers();
    win.ccBridge = { setChip: vi.fn(() => new Promise(() => {})) };
    const result = setChipWithin('s1', chip, 50);
    await vi.advanceTimersByTimeAsync(50);
    await expect(result).resolves.toEqual({ ok: false, code: 'TIMEOUT' });
  });

  // Invariant: it never rejects: a throwing, rejecting, non-promise or malformed bridge answer resolves HOST_ERROR.
  it('a throwing, rejecting or malformed setChip resolves HOST_ERROR', async () => {
    const failures: [string, () => unknown][] = [
      ['throws', () => { throw new Error('boom'); }],
      ['rejects', () => Promise.reject(new Error('boom'))],
      ['returns a non-promise', () => undefined],
      ['resolves to a non-result', async () => 'yes'],
    ];
    for (const [what, impl] of failures) {
      win.ccBridge = { setChip: vi.fn(impl) };
      await expect(setChipWithin('s1', chip, 50), what).resolves.toEqual({ ok: false, code: 'HOST_ERROR' });
    }
  });

  // Invariant: with no bridge, or none with setChip, nothing is called and the result is NO_BRIDGE.
  it('refuses with NO_BRIDGE when there is no setChip', async () => {
    await expect(setChipWithin('s1', chip, 50)).resolves.toEqual({ ok: false, code: 'NO_BRIDGE' });
    win.ccBridge = {};
    await expect(setChipWithin('s1', chip, 50)).resolves.toEqual({ ok: false, code: 'NO_BRIDGE' });
  });
});

describe('chipUnavailableReason', () => {
  // Invariant: no bridge and a bridge without setChip give different reasons; a bridge with setChip gives none.
  it('distinguishes no bridge from a bridge without setChip', () => {
    const none = chipUnavailableReason();
    win.ccBridge = {};
    const old = chipUnavailableReason();
    expect(none).toMatch(/inside cc/);
    expect(old).toMatch(/update cc/);
    win.ccBridge = { setChip: vi.fn() };
    expect(chipUnavailableReason()).toBeNull();
  });
});
