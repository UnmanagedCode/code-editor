import type { Plugin } from 'vite';

const VENDORED = '/node_modules/monaco-editor/esm/vs/base/browser/dompurify/dompurify.js';

/**
 * Builds monaco-editor against the npm `dompurify` in place of the copy it vendors, which npm `overrides` cannot reach.
 * Remove this plugin and the override once monaco-editor bundles a fixed DOMPurify.
 */
export function redirectMonacoDompurify(): Plugin {
  let redirected = false;
  return {
    name: 'redirect-monaco-dompurify',
    apply: 'build',
    enforce: 'pre',
    buildStart() {
      redirected = false;
    },
    async resolveId(source, importer, options) {
      if (!source.endsWith('dompurify.js')) return null;
      const next = { ...options, skipSelf: true };
      const found = await this.resolve(source, importer, next);
      if (!found?.id.endsWith(VENDORED)) return null;
      const replacement = await this.resolve('dompurify', importer, next);
      if (!replacement) this.error('monaco-editor’s DOMPurify cannot be redirected: the dompurify package does not resolve');
      redirected = true;
      return replacement;
    },
    buildEnd(error) {
      if (!error && !redirected) this.error(`nothing imported ${VENDORED}: monaco-editor's vendored DOMPurify was not redirected`);
    },
  };
}
