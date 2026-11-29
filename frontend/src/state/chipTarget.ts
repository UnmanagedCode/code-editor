import { useCallback, useEffect, useState } from 'react';
import { onActiveSession, type BridgeSession } from '@/lib/ccBridge';
import { endpoints } from '@/lib/endpoints';

/**
 * cc's active session and whether it can take a chip. `ccBridge.session` carries no liveness and no label, so the page
 * asks its backend for the live sessions.
 * - `none`: cc reports no session (or has not reported yet).
 * - `checking`: no answer yet for this session.
 * - `live`: running; `label` is cc's untrusted display label.
 * - `not-live`: absent from the live list (ended, or cc's read-only ended pane).
 * - `unknown`: the lookup failed; `label` is the bridge's `project[ / worktree]`. setChip stays the authority.
 */
export type ChipTarget =
  | { state: 'none' }
  | { state: 'checking'; session: BridgeSession }
  | { state: 'live'; session: BridgeSession; label: string }
  | { state: 'not-live'; session: BridgeSession }
  | { state: 'unknown'; session: BridgeSession; label: string };

type Answer = { sessionId: string } & ({ kind: 'live'; label: string } | { kind: 'not-live' } | { kind: 'unknown' });

/**
 * Follows cc's active session and looks it up on every session change, whenever the frame regains focus, and on `recheck()`.
 * A new lookup aborts the previous one; only the latest applies. A re-lookup for the same session keeps showing the last
 * answer until the new one lands, so a focus event does not flicker the action disabled.
 */
export function useChipTarget(): { target: ChipTarget; recheck: () => void } {
  const [session, setSession] = useState<BridgeSession | null>(null);
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [tick, setTick] = useState(0);
  const recheck = useCallback(() => setTick((n) => n + 1), []);

  useEffect(() => onActiveSession((s) => setSession(s ?? null)), []);
  useEffect(() => {
    window.addEventListener('focus', recheck);
    return () => window.removeEventListener('focus', recheck);
  }, [recheck]);

  const sessionId = session?.sessionId ?? null;
  useEffect(() => {
    if (sessionId === null) return;
    const controller = new AbortController();
    endpoints.sessions(controller.signal).then(
      (r) => {
        if (controller.signal.aborted) return;
        const found = r.sessions.find((s) => s.sessionId === sessionId);
        setAnswer(found ? { sessionId, kind: 'live', label: found.label } : { sessionId, kind: 'not-live' });
      },
      (e) => {
        if (controller.signal.aborted) return;
        console.warn('Code Editor: could not look up cc sessions; adding to the active session is left to cc to accept or refuse', e);
        setAnswer({ sessionId, kind: 'unknown' });
      },
    );
    return () => controller.abort();
  }, [sessionId, tick]);

  if (!session) return { target: { state: 'none' }, recheck };
  const a = answer?.sessionId === session.sessionId ? answer : null;
  if (!a) return { target: { state: 'checking', session }, recheck };
  if (a.kind === 'live') return { target: { state: 'live', session, label: a.label }, recheck };
  if (a.kind === 'not-live') return { target: { state: 'not-live', session }, recheck };
  return { target: { state: 'unknown', session, label: `${session.project}${session.worktree ? ` / ${session.worktree}` : ''}` }, recheck };
}
