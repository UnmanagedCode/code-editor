// Add to prompt on a phone (the editor context menu is not the touch path), inside cc.
import { editor } from '../lib.mjs';

export const options = { embedded: true, context: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 } };

export default async function ({ page, url, app, shot, check }) {
  await page.goto(`${url}/?plugin=${encodeURIComponent('/plugins/code-editor/?project=app&file=src%2Fmain.ts')}`);
  await editor(app).waitFor();
  const button = app.getByRole('button', { name: 'Add to prompt', exact: true });
  await page.waitForFunction(() => document.querySelector('#plugin').contentDocument.querySelector('button[aria-label="Add to prompt"]:not([disabled])'));
  await editor(app).tap();
  await page.keyboard.press('Control+A');
  await shot('button');
  await button.tap();
  await app.getByRole('status').filter({ hasText: 'Added to Worktree worker' }).waitFor();
  const chips = await page.evaluate(() => window.__chips);
  check(chips.length === 1 && chips[0].title === 'main.ts:1-14', 'the selection chip is titled by file and its selected lines');
  await shot('added');
}
