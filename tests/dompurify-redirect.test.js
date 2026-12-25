import assert from 'node:assert/strict';
import test from 'node:test';
import { redirectMonacoDompurify } from '../frontend/dompurifyRedirect.ts';

const VENDORED = '/x/node_modules/monaco-editor/esm/vs/base/browser/dompurify/dompurify.js';
const NPM = '/x/node_modules/dompurify/dist/purify.es.mjs';

// The plugin context: `resolve` answers from a table, `error` throws as Rollup's does.
const context = (table) => ({
  resolve: async (source) => (table[source] ? { id: table[source] } : null),
  error: (message) => { throw new Error(message); },
});
const started = (ctx) => {
  const plugin = redirectMonacoDompurify();
  plugin.buildStart.call(ctx);
  return plugin;
};
const resolve = (plugin, ctx, source) => plugin.resolveId.call(ctx, source, '/x/importer.js', {});

test('monaco’s vendored DOMPurify resolves to the npm package, and the build then ends cleanly', async () => {
  const ctx = context({ './dompurify/dompurify.js': VENDORED, dompurify: NPM });
  const plugin = started(ctx);
  assert.deepEqual(await resolve(plugin, ctx, './dompurify/dompurify.js'), { id: NPM });
  plugin.buildEnd.call(ctx);
});

test('another dompurify.js is left alone, and a build that redirected nothing fails', async () => {
  const ctx = context({ './dompurify.js': '/x/src/dompurify.js', dompurify: NPM });
  const plugin = started(ctx);
  assert.equal(await resolve(plugin, ctx, './dompurify.js'), null);
  assert.throws(() => plugin.buildEnd.call(ctx), /was not redirected/);
});

test('the build fails when the npm package does not resolve', async () => {
  const ctx = context({ './dompurify/dompurify.js': VENDORED });
  await assert.rejects(resolve(started(ctx), ctx, './dompurify/dompurify.js'), /does not resolve/);
});
