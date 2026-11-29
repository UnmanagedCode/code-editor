import { Refusal } from '../refusals.js';
import { ccFetch, parseJson } from './fetch.js';

const DEAD = new Set(['exited', 'crashed']);

/**
 * The live sessions, so the page can tell whether cc's active session is running and name it, from `GET /api/instances`.
 * Only the id and label pass through: a session row also carries its cwd, prompts and model, which the page has no use for.
 */
export async function listSessions() {
  const { res, text } = await ccFetch('/api/instances', {}, { timeoutMs: 15_000, retry: true });
  const rows = parseJson(text);
  if (res.status !== 200 || !Array.isArray(rows)) throw new Refusal('CONDUCTOR_UNAVAILABLE', `code-conductor GET /api/instances: HTTP ${res.status}`);
  const sessions = rows
    .filter((r) => typeof r?.sessionId === 'string' && r.sessionId && typeof r.project === 'string' && !DEAD.has(r.status))
    .map((r) => ({ sessionId: r.sessionId, label: typeof r.displayLabel === 'string' ? r.displayLabel : r.sessionId }));
  return { sessions };
}
