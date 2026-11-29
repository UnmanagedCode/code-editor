import { useCallback, useRef, useState, type RefObject } from 'react';
import type { EditorHandle, EditorHost } from '@/editor/EditorHost';
import { chipUnavailableReason, NO_BRIDGE_REASON, setChipWithin } from '@/lib/ccBridge';
import { absPath, buildChip } from '@/lib/chipContext';
import type { Target } from '@/lib/endpoints';
import { SET_CHIP_TIMEOUT_MS } from '@/lib/limits';
import { isDirty, type Tab } from './tabs';
import type { ChipTarget } from './chipTarget';

export type StatusTone = 'info' | 'ok' | 'error';

/** What the user is told for each `setChip` result code (cc's, plus the page's own `TIMEOUT` and `NO_BRIDGE`). */
const CHIP_REFUSALS: Record<string, string> = {
  SESSION_NOT_LIVE: "cc's active session is no longer running, so it did not take the context.",
  VIEW_ONLY: 'cc is in view-only mode for this session, so it does not take context.',
  REQUEST_FAILED: 'cc could not reach its server to add the context. Try again.',
  HOST_ERROR: 'cc failed to add the context. Try again.',
  INVALID_ARGUMENT: 'cc refused the context as invalid.',
  TIMEOUT: "cc did not answer in time; the context may or may not have been added. Check the session's composer before adding again.",
  NO_BRIDGE: NO_BRIDGE_REASON,
};
const refusalText = (code: string | undefined) => CHIP_REFUSALS[code ?? ''] ?? `cc refused the context (${code ?? 'no reason given'}).`;

function blockedReason(target: ChipTarget, rootPath: string | null): string | null {
  const bridge = chipUnavailableReason();
  if (bridge) return bridge;
  if (rootPath === null) return 'cc reports no path for this project, so Code Editor cannot link to the file';
  switch (target.state) {
    case 'none': return 'Select a session in cc to add context to it';
    case 'checking': return "Checking cc's active session…";
    case 'not-live': return "cc's active session is not running, so it cannot take context";
    default: return null;
  }
}

/**
 * "Add to prompt": puts the active tab's selection (or, with none, the whole file) on cc's active session as a context chip.
 * `blocked` is why it cannot run now; `add` then only reports that reason. One call is in flight at a time.
 */
export function useAddToPrompt({ target, recheck, root, rootPath, active, hasSelection, editor, host, onStatus }: {
  target: ChipTarget;
  recheck: () => void;
  root: Target;
  rootPath: string | null;
  active: Tab | null;
  hasSelection: boolean;
  editor: RefObject<EditorHandle | null>;
  host: EditorHost;
  onStatus: (text: string, tone: StatusTone) => void;
}) {
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const blocked = blockedReason(target, rootPath);
  const what = hasSelection ? 'the selection' : 'this file';
  const title = blocked ?? (busy ? 'Adding…' : `Add ${what} to cc's prompt (Ctrl/Cmd+K Ctrl/Cmd+M)`);

  const add = useCallback(async () => {
    if (pending.current) return;
    if (blocked) { onStatus(blocked, 'info'); return; }
    if (!active || !rootPath || (target.state !== 'live' && target.state !== 'unknown')) return;
    const selection = editor.current?.getSelection() ?? null;
    const chip = buildChip({
      abs: absPath(rootPath, active.path), path: active.path, range: selection?.range ?? null, project: root.project, worktree: root.worktree,
      selection: selection?.text, lang: host.languageFor(active.path), dirty: isDirty(active),
    });
    pending.current = true;
    setBusy(true);
    const result = await setChipWithin(target.session.sessionId, chip, SET_CHIP_TIMEOUT_MS);
    pending.current = false;
    setBusy(false);
    if (result.ok) { onStatus(`Added to ${target.label}`, 'ok'); return; }
    if (result.code === 'SESSION_NOT_LIVE') recheck();
    onStatus(refusalText(result.code), 'error');
  }, [blocked, active, rootPath, target, editor, root, host, onStatus, recheck]);

  return { blocked, busy, title, add };
}
