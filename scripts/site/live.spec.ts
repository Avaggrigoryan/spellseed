import { readFile } from 'node:fs/promises';
import { expect, goToPlace, openExample, test } from '../../e2e/support.ts';

/** Looks at the website itself, after it was put on the internet: SITE=https://… npm run e2e:site */

test('opens, makes a dictionary, and keeps working without the internet', async ({ page, context }) => {
  await openExample(page);
  await goToPlace(page, 'home');
  const waiting = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download for LibreOffice' }).click();
  const download = await waiting;
  expect(download.suggestedFilename()).toMatch(/\.oxt$/);
  const start = (await readFile(await download.path())).subarray(0, 2).toString();
  expect(start, 'the first bytes of a zip file').toBe('PK');

  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'Take it home' })).toBeVisible();
});

test('leads to its source code', async ({ page, request }) => {
  await page.goto('./');
  const addresses = await page.locator('a[href^="https://github.com/"]').evaluateAll((links) => [...new Set((links as HTMLAnchorElement[]).map(({ href }) => href))]);
  expect(addresses.length).toBeGreaterThan(0);
  for (const address of addresses) expect((await request.get(address)).status(), address).toBe(200);
});
