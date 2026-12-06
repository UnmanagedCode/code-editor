import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { OPEN_LINK_PATH } from '../src/routes/openLink.js';

const root = path.join(import.meta.dirname, '..');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'conductor.plugin.json'), 'utf8'));

test('the product name is "Code Editor" in the manifest name and page title; the Apps-menu nav label is the bare "Editor"', () => {
  assert.equal(manifest.name, 'Code Editor');
  assert.equal(manifest.frontend.navLabel, 'Editor');
  const html = fs.readFileSync(path.join(root, 'frontend/index.html'), 'utf8');
  assert.equal(/<title>([^<]*)<\/title>/.exec(html)?.[1], 'Code Editor');
});

test('identity and backend contract: id, pluginApi, start command and the health path the server serves', () => {
  assert.equal(manifest.id, 'code-editor');
  assert.equal(manifest.pluginApi, 1);
  assert.equal(manifest.backend.healthPath, '/api/health');
  assert.equal(manifest.backend.start, 'node server.js');
});

test('frontend keys stay within cc’s allowed set, and the page is kept alive so unsaved buffers survive leaving the view', () => {
  const allowed = new Set(['path', 'navLabel', 'category', 'keepAlive', 'icon']);
  assert.deepEqual(Object.keys(manifest.frontend).filter((k) => !allowed.has(k)), []);
  assert.equal(manifest.frontend.keepAlive, true);
  assert.ok(manifest.frontend.path.startsWith('/'));
});

test('menu items: a project and a worktree entry with trimmed labels and a path under the plugin', () => {
  const scopes = manifest.menuItems.map((m) => m.scope).sort();
  assert.deepEqual(scopes, ['project', 'worktree']);
  for (const m of manifest.menuItems) {
    assert.equal(m.label, m.label.trim());
    assert.ok(m.label.length > 0);
    assert.ok(m.path.startsWith('/') && !m.path.startsWith('//'));
  }
});

test('conventions: one conductor-scope entry, correctly shaped, whose fragment file exists in the plugin', () => {
  // Invariant: the link convention is contributed to the conductor only, never to projects or workspaces.
  assert.equal(manifest.conventions.length, 1);
  const [c] = manifest.conventions;
  assert.deepEqual(Object.keys(c).sort(), ['description', 'file', 'name', 'scope', 'slug']);
  assert.equal(c.scope, 'conductor');
  assert.match(c.slug, /^[a-z][a-z0-9-]*$/);
  assert.ok(c.slug.length <= 40);
  for (const k of ['name', 'description']) assert.ok(typeof c[k] === 'string' && c[k].trim() === c[k] && c[k].length > 0, k);
  assert.match(c.file, /^(?!\/)(?!.*(?:^|\/)\.\.(?:\/|$)).+\.md$/);
  assert.ok(fs.statSync(path.join(root, c.file)).isFile(), `${c.file} exists`);
});

test('handles: exactly one `file` entry, whose endpoint is the route the backend serves', () => {
  // Invariant: the manifest points cc's file-link fan-out at the route the backend mounts.
  assert.deepEqual(manifest.handles, [{ kind: 'file', endpoint: OPEN_LINK_PATH }]);
});
