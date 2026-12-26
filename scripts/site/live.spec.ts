import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { expect, goToPlace, isStored, openExample, test } from '../../e2e/support.ts';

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

  await isStored(page);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'Take it home' })).toBeVisible();
});

test('leads to its source code', async ({ page, request }) => {
  await page.goto('./');
  const addresses = await page.locator('a[href^="https://github.com/"]').evaluateAll((links) => [...new Set((links as HTMLAnchorElement[]).map(({ href }) => href))]);
  expect(addresses.length).toBeGreaterThan(0);
  for (const address of addresses) {
    // GitHub answers 429 when it has had too many questions from the same computers. That says nothing about the page.
    expect([200, 429], address).toContain((await request.get(address)).status());
    const file = /\/blob\/main\/([^#?]+)/.exec(address)?.[1];
    if (file) expect(existsSync(new URL(`../../${file}`, import.meta.url)), `${file} is in the repository`).toBe(true);
  }
});
