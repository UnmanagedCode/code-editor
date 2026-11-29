// Outside cc there is no bridge: the button is shown but disabled, and its title says to open Code Editor inside cc.
import { editor } from '../lib.mjs';

export default async function ({ page, url, app, shot, check }) {
  await page.goto(`${url}/?project=app&file=src%2Fmain.ts`);
  await editor(app).waitFor();
  const button = app.getByRole('button', { name: 'Add to prompt', exact: true });
  await button.waitFor();
  check(await button.isDisabled(), 'standalone the button is disabled');
  check((await button.getAttribute('title')).includes('inside cc'), 'its title says to open Code Editor inside cc');
  await shot('disabled');
}
