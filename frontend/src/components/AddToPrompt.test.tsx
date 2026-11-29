import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { buildChip, DIRTY_NOTE, FILE_DIRTY_NOTE } from '@/lib/chipContext';
import { endpoints } from '@/lib/endpoints';
import { SET_CHIP_TIMEOUT_MS } from '@/lib/limits';
import { installBackend } from '@/test/fakeBackend';
import { renderWithHost } from '@/test/render';
import { Workspace } from './Workspace';

const target = { project: 'app', worktree: 'w1' };
const ROOT = '/srv/app/.worktrees/w1';
const FILES = { 'src/a.ts': 'one\ntwo\nthree\nfour\n', 'blob.bin': { binary: true as const, size: 1234 } };
const LIVE: Live = { sessionId: 's1', project: 'app', worktree: 'w1' };

type Live = { sessionId: string; project: string; worktree: string | null };
type Session = Live | null | undefined;
type Bridge = { session: Session; onSession: (fn: (s: Session) => void) => () => void; setChip?: ReturnType<typeof vi.fn> };
const win = window as unknown as { ccBridge?: unknown };
let announce: (s: Session) => void = () => {};
function installBridge(session: Session = LIVE, result: unknown = { ok: true }) {
  const bridge: Bridge = {
    session,
    onSession: (fn) => { announce = fn; if (session !== undefined) fn(session); return () => {}; },
    setChip: vi.fn(async () => result),
  };
  win.ccBridge = bridge;
  return bridge as Bridge & { setChip: ReturnType<typeof vi.fn> };
}
let sessions: MockSessions;
type MockSessions = MockInstance<typeof endpoints.sessions>;
const live = (...rows: [string, string][]) => ({ sessions: rows.map(([sessionId, label]) => ({ sessionId, label })) });
afterEach(() => { delete win.ccBridge; announce = () => {}; vi.useRealTimers(); });

/** The workspace on `file` with `endpoints.sessions` answering `lookup` (a listing, or a function for the mock). */
async function mount(file: string, lookup: (spy: MockSessions) => void, rootPath: string | null = ROOT) {
  installBackend({ files: FILES });
  sessions = vi.spyOn(endpoints, 'sessions');
  lookup(sessions);
  const ctx = renderWithHost(<Workspace target={target} rootPath={rootPath} initialFile={file} reveal={null} onRevealHandled={() => {}} onFileChange={() => {}} />);
  await screen.findByRole('tab', { name: file.split('/').pop() });
  return ctx;
}
const open = (file = 'src/a.ts', listing = live(['s1', 'Worker']), rootPath: string | null = ROOT) => mount(file, (s) => s.mockResolvedValue(listing), rootPath);
const button = () => screen.getByRole('button', { name: 'Add to prompt' }) as HTMLButtonElement;
const enabled = () => waitFor(() => expect(button().disabled).toBe(false));
const SEL = { range: { start: 2, end: 3 }, text: 'two\nthree' };
const base = { abs: `${ROOT}/src/a.ts`, path: 'src/a.ts', project: 'app', worktree: 'w1', lang: 'typescript', dirty: false };

describe('Add to prompt', () => {
  // Invariant: with a selection the button sets exactly the built selection chip on the active session and reports it by the session's label.
  it('adds the selection as a chip on the active session', async () => {
    const bridge = installBridge();
    const ctx = await open();
    await enabled();
    expect(button().title).toMatch(/^Add the selection|^Add this file/);
    act(() => ctx.fake.lastMount().select(SEL));
    expect(button().title).toBe("Add the selection to cc's prompt (Ctrl/Cmd+K Ctrl/Cmd+M)");
    await ctx.user.click(button());
    expect(bridge.setChip).toHaveBeenCalledTimes(1);
    expect(bridge.setChip).toHaveBeenCalledWith('s1', buildChip({ ...base, range: SEL.range, selection: SEL.text }));
    expect((await screen.findByRole('status')).textContent).toBe('Added to Worker');
  });

  // Invariant: with no selection the button adds the whole file: the file name as title and only the path reference as data.
  it('adds the whole file when nothing is selected', async () => {
    const bridge = installBridge();
    const ctx = await open();
    await enabled();
    expect(button().title).toBe("Add this file to cc's prompt (Ctrl/Cmd+K Ctrl/Cmd+M)");
    await ctx.user.click(button());
    expect(bridge.setChip).toHaveBeenCalledWith('s1', buildChip({ ...base, range: null }));
    expect(bridge.setChip.mock.calls[0][1].title).toBe('a.ts');
    expect(bridge.setChip.mock.calls[0][1].data.split('\n')).toHaveLength(1);
  });

  // Invariant: the Monaco action (context menu / chord) makes the same call as the button.
  it('the editor action adds the same chip as the button', async () => {
    const bridge = installBridge();
    const ctx = await open();
    await enabled();
    act(() => ctx.fake.lastMount().select(SEL));
    await ctx.user.click(button());
    act(() => ctx.fake.lastMount().options.onAddToPrompt());
    await waitFor(() => expect(bridge.setChip).toHaveBeenCalledTimes(2));
    expect(bridge.setChip.mock.calls[1]).toEqual(bridge.setChip.mock.calls[0]);
  });

  describe('blocked', () => {
    // Invariant: each blocked case disables the button with its reason as title; the action only shows that reason (info) and never calls setChip.
    const cases: [string, () => Promise<{ ctx: Awaited<ReturnType<typeof open>>; reason: RegExp; bridge?: { setChip?: ReturnType<typeof vi.fn> } }>][] = [
      ['no bridge', async () => { const ctx = await open(); return { ctx, reason: /inside cc/ }; }],
      ['a bridge without setChip', async () => { const b = installBridge(); delete (b as { setChip?: unknown }).setChip; const ctx = await open(); return { ctx, reason: /update cc/, bridge: b }; }],
      ['no root path', async () => { const b = installBridge(); const ctx = await open('src/a.ts', live(['s1', 'W']), null); return { ctx, reason: /no path for this project/, bridge: b }; }],
      ['no session', async () => { const b = installBridge(null); const ctx = await open(); return { ctx, reason: /Select a session in cc/, bridge: b }; }],
      ['lookup pending', async () => { const b = installBridge(); const ctx = await mount('src/a.ts', (s) => s.mockReturnValue(new Promise(() => {}))); return { ctx, reason: /Checking/, bridge: b }; }],
      ['session not in the live list', async () => { const b = installBridge(); const ctx = await open('src/a.ts', live(['other', 'X'])); return { ctx, reason: /not running/, bridge: b }; }],
    ];
    for (const [name, setup] of cases) {
      it(name, async () => {
        const { ctx, reason, bridge } = await setup();
        const b = await waitFor(() => { const el = button(); expect(el.title).toMatch(reason); return el; });
        expect(b.disabled).toBe(true);
        act(() => ctx.fake.lastMount().options.onAddToPrompt());
        expect(screen.getByRole('status').textContent).toBe(b.title);
        expect(bridge?.setChip?.mock.calls ?? []).toHaveLength(0);
      });
    }

    // Invariant: the editor action on a blocked page shows the reason as an info status and calls nothing.
    it('the action shows the reason and calls nothing', async () => {
      const bridge = installBridge(null);
      const ctx = await open();
      act(() => ctx.fake.lastMount().options.onAddToPrompt());
      expect(screen.getByRole('status').textContent).toMatch(/Select a session in cc/);
      expect(bridge.setChip).not.toHaveBeenCalled();
    });
  });

  // Invariant: a session change through onSession and a window focus each trigger a new lookup, and the button follows: live → not live → live.
  it('re-checks on session change and on focus', async () => {
    installBridge();
    await open();
    await enabled();
    expect(sessions).toHaveBeenCalledTimes(1);
    sessions.mockResolvedValue(live(['other', 'X']));
    act(() => { window.dispatchEvent(new Event('focus')); });
    await waitFor(() => expect(button().disabled).toBe(true));
    expect(sessions).toHaveBeenCalledTimes(2);
    sessions.mockResolvedValue(live(['s1', 'Worker'], ['s2', 'Other']));
    act(() => announce({ sessionId: 's2', project: 'app', worktree: null }));
    await enabled();
    expect(sessions).toHaveBeenCalledTimes(3);
  });

  // Invariant: a failed lookup leaves the action enabled (setChip decides) and success names the bridge's project / worktree.
  it('a failed lookup stays enabled and names the session from the bridge', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const bridge = installBridge();
    const ctx = await mount('src/a.ts', (s) => s.mockRejectedValue(new Error('down')));
    await enabled();
    await ctx.user.click(button());
    expect((await screen.findByRole('status')).textContent).toBe('Added to app / w1');
    expect(bridge.setChip).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalled();
  });

  // Invariant: a superseded lookup that ignores its abort signal and resolves late never replaces the newer answer.
  it('a late answer from a superseded lookup is ignored', async () => {
    installBridge();
    let late: (r: ReturnType<typeof live>) => void = () => {};
    await mount('src/a.ts', (s) => s.mockImplementationOnce(() => new Promise((r) => { late = r; })).mockResolvedValue(live(['other', 'X'])));
    act(() => { window.dispatchEvent(new Event('focus')); });
    await waitFor(() => expect(button().title).toMatch(/not running/));
    await act(async () => late(live(['s1', 'Worker'])));
    expect(button().disabled).toBe(true);
    expect(button().title).toMatch(/not running/);
  });

  // Invariant: each cc refusal code shows a distinct alert, an unknown code's message names it, and no "Added" status appears.
  it('each refusal shows an alert', async () => {
    const bridge = installBridge();
    const ctx = await open();
    await enabled();
    const seen = new Set<string>();
    for (const code of ['SESSION_NOT_LIVE', 'VIEW_ONLY', 'REQUEST_FAILED', 'HOST_ERROR', 'INVALID_ARGUMENT']) {
      bridge.setChip.mockResolvedValueOnce({ ok: false, code });
      await ctx.user.click(button());
      const text = (await screen.findByRole('alert')).textContent!;
      seen.add(text);
      await waitFor(() => expect(button().disabled).toBe(false));
      expect(screen.queryByRole('status')).toBeNull();
    }
    expect(seen.size).toBe(5);
    bridge.setChip.mockResolvedValueOnce({ ok: false, code: 'WEIRD' });
    await ctx.user.click(button());
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('WEIRD'));
    expect(screen.queryByText(/^Added/)).toBeNull();
  });

  // Invariant: SESSION_NOT_LIVE re-looks the session up, so the button then reflects that it ended.
  it('SESSION_NOT_LIVE triggers a re-lookup', async () => {
    const bridge = installBridge(LIVE, { ok: false, code: 'SESSION_NOT_LIVE' });
    const ctx = await open();
    await enabled();
    sessions.mockResolvedValue(live());
    await ctx.user.click(button());
    await waitFor(() => expect(sessions).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(button().disabled).toBe(true));
    expect(bridge.setChip).toHaveBeenCalledTimes(1);
  });

  // Invariant: a setChip that never answers ends at SET_CHIP_TIMEOUT_MS with an alert, and the button works again.
  it('a silent cc times out with an alert and re-enables the button', async () => {
    const bridge = installBridge();
    await open();
    await enabled();
    bridge.setChip.mockImplementation(() => new Promise(() => {}));
    vi.useFakeTimers();
    fireEvent.click(button());
    expect(button().disabled).toBe(true);
    await act(async () => { await vi.advanceTimersByTimeAsync(SET_CHIP_TIMEOUT_MS); });
    expect(screen.getByRole('alert').textContent).toMatch(/did not answer in time/);
    expect(button().disabled).toBe(false);
  });

  // Invariant: while a call is pending the button is disabled ("Adding…") and a second trigger does not call setChip again.
  it('ignores a second trigger while one is pending', async () => {
    const bridge = installBridge();
    let finish: (r: { ok: boolean }) => void = () => {};
    bridge.setChip.mockImplementation(() => new Promise((r) => { finish = r; }));
    const ctx = await open();
    await enabled();
    fireEvent.click(button());
    await waitFor(() => expect(button().title).toBe('Adding…'));
    act(() => ctx.fake.lastMount().options.onAddToPrompt());
    fireEvent.click(button());
    expect(bridge.setChip).toHaveBeenCalledTimes(1);
    await act(async () => finish({ ok: true }));
    await waitFor(() => expect(button().disabled).toBe(false));
  });

  // Invariant: a dirty tab puts the matching dirty note on the data's first line, for a selection and for a whole file.
  it('a dirty tab adds the dirty note', async () => {
    const bridge = installBridge();
    const ctx = await open();
    await enabled();
    act(() => ctx.fake.modelFor('src/a.ts').type('one\ntwo\nthree\nfour\nfive\n'));
    await ctx.user.click(button());
    expect(bridge.setChip.mock.calls[0][1].data.endsWith(FILE_DIRTY_NOTE)).toBe(true);
    act(() => ctx.fake.lastMount().select(SEL));
    await ctx.user.click(button());
    expect(bridge.setChip.mock.calls[1][1].data.split('\n')[0].endsWith(DIRTY_NOTE)).toBe(true);
  });

  // Invariant: a session label is untrusted text and never becomes markup.
  it('a label with markup renders as text', async () => {
    installBridge();
    const ctx = await open('src/a.ts', live(['s1', '<b>evil</b>']));
    await enabled();
    await ctx.user.click(button());
    expect((await screen.findByRole('status')).textContent).toBe('Added to <b>evil</b>');
    expect(ctx.container.ownerDocument.querySelector('b')).toBeNull();
  });

  // Invariant: a binary tab still shows the button, and it adds a whole-file chip.
  it('a binary tab adds a whole-file chip', async () => {
    const bridge = installBridge();
    const ctx = await open('blob.bin');
    await enabled();
    await ctx.user.click(button());
    expect(bridge.setChip).toHaveBeenCalledWith('s1', buildChip({ ...base, path: 'blob.bin', abs: `${ROOT}/blob.bin`, lang: 'plaintext', range: null }));
  });
});
