// Add to prompt inside cc: the whole-file chip (no selection), the selection chip via the editor context menu and via the
// chord, a refusal alert, and the button following cc's active session (not running, then none), through cc's real bridge.
import { editor } from '../lib.mjs';
import { SESSION } from '../host.mjs';

export const options = { embedded: true };

export default async function ({ page, url, app, world, shot, check }) {
  await page.goto(`${url}/?plugin=${encodeURIComponent('/plugins/code-editor/?project=app&worktree=wt1&file=src%2Fwt.ts')}`);
  await editor(app).waitFor();
  const button = app.getByRole('button', { name: 'Add to prompt', exact: true });
  const chips = () => page.evaluate(() => window.__chips);
  await page.waitForFunction(() => document.querySelector('#plugin').contentDocument.querySelector('button[aria-label="Add to prompt"]:not([disabled])'));
  check(await button.isEnabled(), 'with no selection the button is enabled');

  await button.click();
  await app.getByRole('status').filter({ hasText: 'Added to Worktree worker' }).waitFor();
  let got = await chips();
  const abs = world.trees.wt.replace(/_/g, '\\_');
  check(got.length === 1 && got[0].sessionId === SESSION.sessionId && got[0].title === 'wt.ts', 'a whole-file chip went to the active session, titled by the file name');
  check(got[0].data.startsWith(`[${abs}/src/wt.ts](http://cc.internal/#open/file/?project=app&worktree=wt1&path=src/wt.ts) `), 'its data links to the file in its checkout, with no line');
  await shot('whole-file');

  await editor(app).click();
  await page.keyboard.press('Control+A');
  await editor(app).click({ button: 'right' });
  const action = app.getByRole('menuitem', { name: /Add to prompt/ });
  await action.waitFor();
  await shot('context-menu');
  // Monaco's menu drops a click that lands right after it opens (its guard against the opening right-click's release),
  // so click while the item is shown and enabled until a chip lands, a bounded number of times.
  for (let attempt = 1; ; attempt++) {
    if (await action.isVisible() && await action.isEnabled()) await action.click({ timeout: 2000 }).catch(() => {});
    try { await page.waitForFunction(() => window.__chips.length > 1, null, { timeout: 1000 }); break; } catch (e) { if (attempt === 5) throw e; }
  }
  got = await chips();
  check(got[1].title === 'wt.ts:1' && got[1].data.includes('```typescript\nexport const wt = true;'), 'the context-menu action adds the selection chip with its fenced text');
  await shot('selection-added');

  await editor(app).click();
  await page.keyboard.press('Control+A');
  await page.keyboard.press('Control+K');
  await page.keyboard.press('Control+M');
  await page.waitForFunction(() => window.__chips.length > 2);
  got = await chips();
  check(JSON.stringify(got[2]) === JSON.stringify(got[1]), 'the chord adds the same chip');

  await page.evaluate(() => { window.__chipResult = { ok: false, code: 'VIEW_ONLY' }; });
  await button.click();
  await app.getByRole('alert').filter({ hasText: 'view-only' }).waitFor();
  await shot('refused');

  await page.evaluate((s) => window.__announce(s), { sessionId: 's-old', project: 'app', worktree: 'wt1' });
  await page.waitForFunction(() => /not running/.test(document.querySelector('#plugin').contentDocument.querySelector('button[aria-label="Add to prompt"]').title));
  check(await button.isDisabled(), 'an ended session disables the button');
  await shot('not-running');
  await page.evaluate(() => window.__announce(null));
  await page.waitForFunction(() => /Select a session/.test(document.querySelector('#plugin').contentDocument.querySelector('button[aria-label="Add to prompt"]').title));
  check(await button.isDisabled(), 'no active session disables the button');
}
