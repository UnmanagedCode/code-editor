// @vitest-environment node
// Gated (`CC_CHECKOUT=<code-conductor checkout> npm run test:cc`): cc's real link fan-out (its request shape, headers,
// timeouts and reply validation) against the real backend endpoint the manifest declares.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { fileURLToPath } from 'node:url';
import { LINK_ROUTE_MAX, openWithHandler, queryHandlers } from 'cc-link-handlers'; // aliased to $CC_CHECKOUT/src/links/handlers.ts by frontend/vitest.cc.config.ts
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { start } from '../server.js';
import { CC_LINK_ROUTE_MAX } from '../src/links/openFile.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'conductor.plugin.json'), 'utf8'));
const [handle] = manifest.handles;

const target = (over: object = {}) => ({
  project: 'app', worktree: null, system: 'local', remoteId: null, root: '/srv/app', path: 'src/a.ts', absPath: '/srv/app/src/a.ts',
  line: null, endLine: null, col: null, endCol: null, ...over,
});

let server: Awaited<ReturnType<typeof start>>;
let dist: string;
let deps: Parameters<typeof queryHandlers>[1];

beforeAll(async () => {
  dist = fs.mkdtempSync(path.join(os.tmpdir(), 'ce-dist-'));
  server = await start({ port: 0, distDir: dist });
  const port = (server.address() as AddressInfo).port;
  deps = {
    linkHandlers: () => [{ id: manifest.id, name: manifest.name, navLabel: manifest.frontend.navLabel, icon: null, endpoint: handle.endpoint }],
    ensureStarted: async () => {},
    portFor: () => port,
    reportUpstreamFailure: () => { throw new Error('the backend was reported unreachable'); },
  };
});
afterAll(async () => {
  server.closeAllConnections();
  await new Promise((r) => server.close(r));
  fs.rmSync(dist, { recursive: true, force: true });
});
afterEach(() => vi.restoreAllMocks());

describe('cc’s link fan-out against the real endpoint', () => {
  // Invariant: cc's real query (its headers, no page header or Origin) gets a clean willing:true for a project file.
  it('a project target: code-editor is the willing handler', async () => {
    const warn = vi.spyOn(console, 'warn');
    const r = await queryHandlers({ verb: 'open', kind: 'file', target: target({ worktree: 'w1', line: 3 }) }, deps);
    expect(r).toEqual({ asked: 1, handlers: [{ id: 'code-editor', name: 'Code Editor', navLabel: 'Code Editor', icon: null }] });
    expect(warn).not.toHaveBeenCalled();
  });

  // Invariant: a target in no project is a clean decline (willing:false), which cc counts silently, not a logged failure.
  it('a project:null target: no handler, and no warning', async () => {
    const warn = vi.spyOn(console, 'warn');
    const r = await queryHandlers({ verb: 'open', kind: 'file', target: target({ project: null, root: null, path: '/elsewhere/a.ts', absPath: '/elsewhere/a.ts' }) }, deps);
    expect(r).toEqual({ asked: 1, handlers: [] });
    expect(warn).not.toHaveBeenCalled();
  });

  // Invariant: cc's open validates the reply's route and turns it into the plugin hash that names cc's resolved place.
  it('open: a route reply cc accepts', async () => {
    const r = await openWithHandler({ pluginId: 'code-editor', verb: 'open', kind: 'file', target: target({ worktree: 'w1', line: 3, endLine: 8 }) }, deps);
    expect(r).toEqual({ result: 'route', hash: '#plugin/code-editor/?ccProject=app&ccWorktree=w1&ccFile=src%2Fa.ts&ccLine=3&ccEndLine=8' });
  });

  // Invariant: an unopenable target reaches cc as a LINK_OPEN_FAILED refusal carrying our reason (cc's toast), never PLUGIN_REPLY_INVALID.
  it('open: an unopenable target becomes cc’s LINK_OPEN_FAILED with the reason', async () => {
    const err = await openWithHandler({ pluginId: 'code-editor', verb: 'open', kind: 'file', target: target({ path: '.git/config' }) }, deps).catch((e) => e);
    expect(err).toMatchObject({ statusCode: 502, code: 'LINK_OPEN_FAILED' });
    expect(err.message).toMatch(/^Code Editor: \S/);
  });

  // Invariant: the route cap code-editor enforces is cc's own.
  it('CC_LINK_ROUTE_MAX equals cc’s LINK_ROUTE_MAX', () => {
    expect(CC_LINK_ROUTE_MAX).toBe(LINK_ROUTE_MAX);
  });
});
