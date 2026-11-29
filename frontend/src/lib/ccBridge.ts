// cc's optional session-awareness bridge (`window.ccBridge`, set by cc's pluginBridge.js inside a cc frame; cc's
// docs/plugins/runtime.md → Bridge protocol). Absent standalone and on a cc without it, so every use tests for it.

export type BridgeSession = { sessionId: string; project: string; worktree: string | null };
/** A call's result; the promise never rejects. */
export type BridgeResult = { ok: boolean; code?: string };
/** A context chip: a one-line title and freeform data cc attaches to the next message the human sends. */
export type ChipContent = { title: string; data: string };
type CcBridge = {
  /** `undefined` until cc's first session message, then the active session or null. Carries no liveness and no label. */
  readonly session?: BridgeSession | null;
  onSession?: (fn: (s: BridgeSession | null) => void) => () => void;
  setChip?: (sessionId: string, chip: ChipContent) => Promise<BridgeResult>;
};

const bridge = (): CcBridge | null => (window as unknown as { ccBridge?: CcBridge }).ccBridge ?? null;

/** The reason shown without a bridge (standalone, or a cc too old to have one). */
export const NO_BRIDGE_REASON = 'Open Code Editor inside cc to add context to a session';

/** Why a chip cannot be added from this page's bridge, or null when the bridge can take one. */
export function chipUnavailableReason(): string | null {
  const b = bridge();
  if (!b) return NO_BRIDGE_REASON;
  return typeof b.setChip === 'function' ? null : 'This cc cannot take context chips; update cc';
}

const normalise = (s: BridgeSession | null | undefined): BridgeSession | null =>
  s && typeof s.sessionId === 'string' && typeof s.project === 'string' ? { sessionId: s.sessionId, project: s.project, worktree: s.worktree ?? null } : null;

/** cc's active session, or null when there is none (or no bridge). */
export const activeSession = (): BridgeSession | null => normalise(bridge()?.session);

/**
 * Follows cc's active session: `fn` runs with each report (at once when one already arrived), `undefined` meaning cc has not
 * reported yet. Without `onSession` the current `session` is read once. Returns the unsubscribe.
 */
export function onActiveSession(fn: (s: BridgeSession | null | undefined) => void): () => void {
  const b = bridge();
  if (typeof b?.onSession === 'function') return b.onSession((s) => fn(normalise(s))) ?? (() => {});
  fn(b?.session === undefined ? undefined : normalise(b.session));
  return () => {};
}

/**
 * `ccBridge.setChip` with a deadline: a page that navigates mid-call never gets cc's reply, so an answer later than `ms`
 * is `TIMEOUT`. Never rejects: a call that throws, rejects, or answers anything but `{ok: boolean}` is `HOST_ERROR`.
 */
export async function setChipWithin(sessionId: string, chip: ChipContent, ms: number): Promise<BridgeResult> {
  const b = bridge();
  if (typeof b?.setChip !== 'function') return { ok: false, code: 'NO_BRIDGE' };
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<BridgeResult>((resolve) => { timer = setTimeout(() => resolve({ ok: false, code: 'TIMEOUT' }), ms); });
  try {
    const r: unknown = await Promise.race([Promise.resolve().then(() => b.setChip!(sessionId, chip)), deadline]);
    if (!r || typeof r !== 'object' || typeof (r as BridgeResult).ok !== 'boolean') return { ok: false, code: 'HOST_ERROR' };
    const { ok, code } = r as BridgeResult;
    return ok ? { ok: true } : { ok: false, code: typeof code === 'string' ? code : undefined };
  } catch {
    return { ok: false, code: 'HOST_ERROR' };
  } finally {
    clearTimeout(timer);
  }
}
