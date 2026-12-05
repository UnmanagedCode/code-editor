// Gated (`CC_CHECKOUT=<code-conductor checkout> npm run test:cc`): cc's real fragment parser and manifest validator accept
// the plugin's conductor convention and `handles` as they ship, and cc's open-link parser accepts every link the
// convention teaches. happy-dom, not node: cc's web link parser reads `location`.
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fileKind } from 'cc-link-kinds'; // aliased to $CC_CHECKOUT/shared/linkKinds.ts by frontend/vitest.cc.config.ts
import { readManifest } from 'cc-manifest'; // aliased to $CC_CHECKOUT/src/plugins/manifest.ts
import { ccLinkIntent } from 'cc-route'; // aliased to $CC_CHECKOUT/web/src/state/route.ts
import { splitSkillPart } from 'cc-skill-part'; // aliased to $CC_CHECKOUT/shared/skillPart.ts
import { describe, expect, it } from 'vitest';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const manifest = JSON.parse(await fs.readFile(path.join(root, 'conductor.plugin.json'), 'utf8'));
const [convention] = manifest.conventions;
/** The two calls readManifest makes of a System, served from this checkout. */
const localSystem = {
  readFile: (p: string) => fs.readFile(p, 'utf8'),
  stat: (p: string) => fs.stat(p).then(() => ({}), () => null),
};

describe('the code-links conductor convention under cc’s own parsers', () => {
  // Invariant: the fragment splits into a non-empty inline part carrying the link template, and a non-empty skill body.
  it('splitSkillPart gives a non-empty inline part with the URL template and a non-empty skill body', async () => {
    const parts = splitSkillPart(await fs.readFile(path.join(root, convention.file), 'utf8'));
    expect(parts.inline.length).toBeGreaterThan(0);
    expect(parts.inline).toContain('http://cc.internal/#open/file/?path=');
    expect(parts.skill?.description.length).toBeGreaterThan(0);
    expect(parts.skill?.body.length).toBeGreaterThan(0);
  });

  // Invariant: cc's manifest loader (shape validation plus the fragment-file and skill-marker check) accepts the manifest with the convention and `handles`.
  it('readManifest accepts the manifest and keeps the conductor convention and the file handler', async () => {
    const result = await readManifest(localSystem as never, root);
    expect(result).not.toBeNull();
    expect(result && 'errors' in result ? result.errors : []).toEqual([]);
    expect(result && 'manifest' in result ? result.manifest.conventions : null).toEqual([expect.objectContaining({ slug: 'code-links', scope: 'conductor', file: 'conventions/code-links.md' })]);
    expect(result && 'manifest' in result ? result.manifest.handles : null).toEqual([{ kind: 'file', endpoint: '/cc/open-link' }]);
  });

  // Invariant: every link template the convention teaches (inline and skill), and each documented drop variant, parses under cc as an `#open/file` link.
  it('every taught link template parses as an #open/file link under cc', async () => {
    const parts = splitSkillPart(await fs.readFile(path.join(root, convention.file), 'utf8'));
    const templates = `${parts.inline}\n${parts.skill?.body ?? ''}`.match(/http:\/\/cc\.internal\/#open\/file\/\?[^)`]*/g) ?? [];
    expect(templates.length).toBeGreaterThan(0);
    const values: Record<string, string> = { '<absolute path>': '/srv/app/src/a.ts', '<relative path>': 'src/a.ts', '<project>': 'app', '<worktree>': 'w1', '<n>': '3', '<m>': '5' };
    const drops = ['&endLine=<m>', '&worktree=<worktree>'];
    const variants = templates.flatMap((t) => [t, ...drops.filter((d) => t.includes(d)).map((d) => t.replace(d, ''))]);
    expect(variants.length).toBeGreaterThan(templates.length);
    for (const template of variants) {
      const link = template.replace(/<[^>]*>/g, (p) => {
        if (!(p in values)) throw new Error(`unknown placeholder ${p} in ${template}`);
        return values[p];
      });
      const intent = ccLinkIntent(link);
      expect(intent, template).toMatchObject({ verb: 'open', kind: 'file' });
      const parsed = fileKind.parse(new URLSearchParams((intent as { query: string }).query));
      expect(parsed, template).toMatchObject({ ok: true });
    }
    expect(templates.some((t) => !t.includes('project=')), 'an absolute-path template').toBe(true);
    expect(templates.some((t) => t.includes('project=')), 'a remote-System template').toBe(true);
  });
});
