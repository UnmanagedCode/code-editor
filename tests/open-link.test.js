import assert from 'node:assert/strict';
import test from 'node:test';
import { CC_LINK_ROUTE_MAX } from '../src/links/openFile.js';
import { OPEN_LINK_PATH } from '../src/routes/openLink.js';
import { startApp } from './_app.js';

// cc's `file` link handler (manifest `handles`): cc POSTs {phase, verb, kind, target} server to server with only a JSON
// content type. Requests here send exactly that, through `raw`, never the page's x-code-editor header or an Origin.

const target = (over = {}) => ({
  project: 'app', worktree: null, system: 'local', remoteId: null, root: '/srv/app', path: 'src/a.ts', absPath: '/srv/app/src/a.ts',
  line: null, endLine: null, col: null, endCol: null, ...over,
});

async function boot(t) {
  const app = await startApp(t, { projects: { app: { dir: '/nonexistent' } } });
  const call = (body, headers = { 'content-type': 'application/json' }) => app.raw('POST', OPEN_LINK_PATH, { headers, body: JSON.stringify(body) });
  const ask = (phase, t2) => call({ phase, verb: 'open', kind: 'file', target: t2 });
  return { app, call, ask };
}

/** The route's query as an object, decoded as the page's parseSearch decodes it. */
const routeQuery = (route) => {
  assert.ok(route.startsWith('/?'), route);
  return Object.fromEntries(new URLSearchParams(route.slice(2)));
};

test('query: a project file, local or on a remote System, is accepted', async (t) => {
  const { ask } = await boot(t);
  // Invariant: a target code-editor can open is accepted.
  const local = await ask('query', target());
  assert.equal(local.status, 200);
  assert.deepEqual(local.body, { willing: true });
  // Invariant: remote projects are opened (through exec), so a remote-System target is accepted too.
  const remote = await ask('query', target({ system: 'remote-1', remoteId: 'box', root: '/srv/cc-remote/app', worktree: 'w1' }));
  assert.equal(remote.status, 200);
  assert.deepEqual(remote.body, { willing: true });
});

test('query: unopenable targets are declined with willing:false, not errored', async (t) => {
  const { ask } = await boot(t);
  const prefix = '/?ccProject=app&ccFile='; // the route of target() before its path; 'a' is kept raw
  const longPath = 'a'.repeat(CC_LINK_ROUTE_MAX - prefix.length + 1);
  const cases = {
    'no project': target({ project: null, root: null, path: '/elsewhere/a.ts', absPath: '/elsewhere/a.ts' }),
    'an empty project': target({ project: '' }),
    'the root itself (.)': target({ path: '.' }),
    'a .git segment': target({ path: '.git/config' }),
    'a .GIT segment (any case)': target({ path: 'sub/.GiT/HEAD' }),
    'a .. segment': target({ path: '../x' }),
    'a route over CC_LINK_ROUTE_MAX': target({ path: longPath }),
  };
  for (const [name, tg] of Object.entries(cases)) {
    const r = await ask('query', tg);
    assert.equal(r.status, 200, name);
    assert.deepEqual(r.body, { willing: false }, name);
  }
});

test('query: a route of exactly CC_LINK_ROUTE_MAX characters is still accepted', async (t) => {
  const { ask } = await boot(t);
  // Invariant: the length cap is cc's bound, inclusive: a route at the limit is opened, one past it declined (above).
  const path = 'a'.repeat(CC_LINK_ROUTE_MAX - '/?ccProject=app&ccFile='.length);
  assert.deepEqual((await ask('query', target({ path }))).body, { willing: true });
  const open = await ask('open', target({ path }));
  assert.equal(open.body.route.length, CC_LINK_ROUTE_MAX);
});

test('open: the route names cc’s resolved place and range', async (t) => {
  const { ask } = await boot(t);
  const route = async (tg) => {
    const r = await ask('open', tg);
    assert.equal(r.status, 200);
    assert.deepEqual(Object.keys(r.body).sort(), ['result', 'route']);
    assert.equal(r.body.result, 'route');
    return r.body.route;
  };
  // Invariant: the worktree is named when cc resolved one, absent for the main checkout.
  assert.deepEqual(routeQuery(await route(target({ worktree: 'w1', line: 3, endLine: 9 }))), { ccProject: 'app', ccWorktree: 'w1', ccFile: 'src/a.ts', ccLine: '3', ccEndLine: '9' });
  assert.deepEqual(routeQuery(await route(target({ line: 3 }))), { ccProject: 'app', ccFile: 'src/a.ts', ccLine: '3' });
  // Invariant: no line means no ccLine (and no ccEndLine); an end equal to the line is a single line.
  assert.deepEqual(routeQuery(await route(target())), { ccProject: 'app', ccFile: 'src/a.ts' });
  assert.deepEqual(routeQuery(await route(target({ line: 4, endLine: 4 }))), { ccProject: 'app', ccFile: 'src/a.ts', ccLine: '4' });
  // Invariant: col/endCol are ignored.
  assert.equal(await route(target({ line: 4, col: 2, endCol: 7 })), await route(target({ line: 4 })));
  // Invariant: characters that are special in a query or a fragment round-trip through URLSearchParams, and the route carries no raw '#'.
  const hostile = target({ project: 'my app&x=1', worktree: 'w#1+', path: 'a b/#+&=%/c.ts', line: 1 });
  const r = await route(hostile);
  assert.ok(!r.includes('#'), r);
  assert.deepEqual(routeQuery(r), { ccProject: 'my app&x=1', ccWorktree: 'w#1+', ccFile: 'a b/#+&=%/c.ts', ccLine: '1' });
});

test('open: an unopenable target answers 200 with a non-empty error, for cc’s toast', async (t) => {
  const { ask } = await boot(t);
  for (const tg of [target({ project: null, root: null, path: '/elsewhere/a.ts' }), target({ path: '.' }), target({ path: '.git/HEAD' })]) {
    const r = await ask('open', tg);
    assert.equal(r.status, 200);
    assert.deepEqual(Object.keys(r.body), ['error']);
    assert.ok(typeof r.body.error === 'string' && r.body.error.length > 0);
  }
});

test('malformed requests are 400 INVALID_ARGUMENT', async (t) => {
  const { call } = await boot(t);
  const ok = { phase: 'query', verb: 'open', kind: 'file', target: target() };
  const cases = {
    'phase other than query/open': { ...ok, phase: 'route' },
    'no phase': { ...ok, phase: undefined },
    'verb other than open': { ...ok, verb: 'edit' },
    'kind other than file': { ...ok, kind: 'url' },
    'target not an object': { ...ok, target: 'src/a.ts' },
    'target an array': { ...ok, target: [] },
    'target null': { ...ok, target: null },
    'project a number': { ...ok, target: target({ project: 1 }) },
    'project missing': { ...ok, target: target({ project: undefined }) },
    'worktree empty': { ...ok, target: target({ worktree: '' }) },
    'worktree a number': { ...ok, target: target({ worktree: 3 }) },
    'path not a string': { ...ok, target: target({ path: null }) },
    'line zero': { ...ok, target: target({ line: 0 }) },
    'line fractional': { ...ok, target: target({ line: 1.5 }) },
    'line a string': { ...ok, target: target({ line: '3' }) },
    'line unsafe': { ...ok, target: target({ line: 2 ** 53 }) },
    'endLine negative': { ...ok, target: target({ line: 1, endLine: -1 }) },
    'endLine a string': { ...ok, target: target({ line: 1, endLine: '2' }) },
  };
  for (const [name, body] of Object.entries(cases)) {
    for (const phase of ['query', 'open']) {
      const b = body.phase === ok.phase ? { ...body, phase } : body;
      const r = await call(b);
      assert.equal(r.status, 400, `${name} (${phase})`);
      assert.equal(r.body.code, 'INVALID_ARGUMENT', `${name} (${phase})`);
    }
  }
  const arr = await call([]);
  assert.equal(arr.status, 400);
  assert.equal(arr.body.code, 'INVALID_ARGUMENT');
});

test('cc’s server-to-server call is accepted without the page’s header or an Origin; the JSON gate holds', async (t) => {
  const { app, call } = await boot(t);
  const body = { phase: 'query', verb: 'open', kind: 'file', target: target() };
  // Invariant: no x-code-editor header and no Origin (exactly what cc sends) is still answered.
  const r = await call(body);
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, { willing: true });
  // Invariant: a non-JSON content type is refused 415, so a cross-site "simple" request never reaches the handler.
  for (const type of ['text/plain', 'application/x-www-form-urlencoded']) {
    const plain = await app.raw('POST', OPEN_LINK_PATH, { headers: { 'content-type': type }, body: JSON.stringify(body) });
    assert.equal(plain.status, 415, type);
    assert.equal(plain.body.code, 'UNSUPPORTED_MEDIA_TYPE', type);
  }
});

test('both phases are side-effect free: no request reaches cc', async (t) => {
  const { app, ask } = await boot(t);
  // Invariant: query and open, accepted or declined, make zero requests to cc (no exec, no lookup).
  for (const phase of ['query', 'open']) {
    await ask(phase, target({ line: 2 }));
    await ask(phase, target({ project: null }));
    await ask(phase, target({ system: 'remote-1', remoteId: 'box' }));
  }
  assert.equal(app.fake.state.requests, 0);
});
