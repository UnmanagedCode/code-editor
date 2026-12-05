// cc's `file` link handler (manifest `handles`, docs/protocol.md → File handler). Keep it pure: the endpoint serving it
// is unguarded (src/routes/openLink.js).
import { normalizeRel } from '../fs/paths.js';
import { Refusal } from '../refusals.js';

/** The longest `route` cc accepts in an open reply: cc's `LINK_ROUTE_MAX` (src/links/handlers.ts), pinned by tests/open-link.cc.test.ts. */
export const CC_LINK_ROUTE_MAX = 2000;

const invalid = (msg) => new Refusal('INVALID_ARGUMENT', msg);
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isLine = (v) => v === null || (Number.isSafeInteger(v) && v >= 1);

/**
 * The page route that opens cc's resolved `target` (a FileTarget), as `{route}`, or why Code Editor cannot open it, as
 * `{reason}`. The route names cc's place (`ccProject`/`ccWorktree`/`ccFile`), never the absolute path: cc's resolution is
 * authoritative. `col`/`endCol` are ignored; the file need not exist (for a missing one the page shows the NOT_FOUND refusal).
 */
export function routeForTarget(target) {
  if (typeof target.project !== 'string' || target.project === '') return { reason: 'the file is in no cc project or worktree' };
  try {
    normalizeRel(target.path);
  } catch (e) {
    return { reason: `cannot open ${JSON.stringify(target.path)} (${e.message})` };
  }
  const q = new URLSearchParams({ ccProject: target.project });
  if (target.worktree) q.set('ccWorktree', target.worktree);
  q.set('ccFile', target.path);
  if (target.line !== null) {
    q.set('ccLine', String(target.line));
    if (target.endLine !== null && target.endLine > target.line) q.set('ccEndLine', String(target.endLine));
  }
  const route = `/?${q}`;
  if (route.length > CC_LINK_ROUTE_MAX) return { reason: `the link is too long to open (over ${CC_LINK_ROUTE_MAX} characters)` };
  return { route };
}

/** cc's query or open request answered: `{willing}`, `{result:'route', route}` or `{error}`. A malformed request throws INVALID_ARGUMENT. */
export function answerOpenLink(body) {
  if (!isObject(body)) throw invalid('the body must be a JSON object');
  const { phase, verb, kind, target } = body;
  if (phase !== 'query' && phase !== 'open') throw invalid("phase must be 'query' or 'open'");
  if (verb !== 'open') throw invalid("verb must be 'open'");
  if (kind !== 'file') throw invalid("kind must be 'file'");
  if (!isObject(target)) throw invalid('target must be an object');
  if (target.project !== null && typeof target.project !== 'string') throw invalid('target.project must be null or a string');
  if (target.worktree !== null && (typeof target.worktree !== 'string' || target.worktree === '')) throw invalid('target.worktree must be null or a non-empty string');
  if (typeof target.path !== 'string') throw invalid('target.path must be a string');
  if (!isLine(target.line)) throw invalid('target.line must be null or a positive integer');
  if (!isLine(target.endLine)) throw invalid('target.endLine must be null or a positive integer');
  const r = routeForTarget(target);
  if (phase === 'query') return { willing: 'route' in r };
  return 'route' in r ? { result: 'route', route: r.route } : { error: r.reason };
}
