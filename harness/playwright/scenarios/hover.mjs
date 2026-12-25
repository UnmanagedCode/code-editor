// A hover renders the markdown of a file's doc comment through Monaco's sanitiser: formatting and links come out as
// elements, while markup carrying a handler and remote images do not become live.
import fs from 'node:fs';
import path from 'node:path';
import { openFromTree, row, waitTokens } from '../lib.mjs';

const DOC_TS = `/**
 * Has **bold words** and a [doc link](https://example.invalid/docs).
 *
 * <img src=x onerror=alert(1)>
 *
 * ![remote picture](https://example.invalid/picture.png)
 */
export const documented = 1;
`;

export default async function ({ page, url, app, world, shot, check }) {
  fs.writeFileSync(path.join(world.trees.app, 'documented.ts'), DOC_TS);
  await page.goto(`${url}/?project=app`);
  await row(app, 'documented.ts').waitFor();
  await openFromTree(app, 'documented.ts');
  await waitTokens(app);

  const hover = app.locator('.monaco-hover').filter({ hasText: 'bold words' });
  // Monaco merges the identifier with its neighbours into one token span, so the hover aims a few characters into it.
  const symbol = app.locator('.view-line > span > span', { hasText: 'documented' }).first();
  // The TypeScript worker may still be starting on the first hover.
  for (let attempt = 0; attempt < 20 && !(await hover.isVisible()); attempt++) {
    await page.mouse.move(0, 0);
    await symbol.hover({ position: { x: 40, y: 8 } });
    await page.waitForTimeout(500);
  }
  await hover.waitFor();
  check(await hover.locator('strong', { hasText: 'bold words' }).count() === 1, 'markdown bold renders as an element');
  check(await hover.locator('a', { hasText: 'doc link' }).count() === 1, 'a markdown link renders as a link');
  check(await hover.locator('[onerror], script').count() === 0, 'no handler or script survives in the hover');
  check(await hover.locator('img[src^="http"]').count() === 0, 'no remote image is loaded');
  await shot('markdown');
}
