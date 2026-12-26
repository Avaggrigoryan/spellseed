import { cp, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, isStored, openExample, serve, test } from './support.ts';

test('opens without a connection, with the project in it', async ({ page, built, baseURL }) => {
  const site = await serve(built, baseURL!);
  await openExample(page, site.address);
  const count = await page.locator('.page-sheet-count').textContent();
  await isStored(page);
  await site.close();
  await page.reload();
  await expect(page.locator('.page-sheet-count')).toHaveText(count!);
  // Also what this visit never asked for: another language and other screens.
  await page.locator('.language-menu select').filter({ visible: true }).selectOption('ar');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('الكلمات');
  await page.goto(`${site.address}#/kit`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Component kit');
  // And letters that nothing needed so far.
  expect(await page.evaluate(async () => (await document.fonts.load('700 1em Andika', 'Ɓ')).length)).toBe(1);
});

test('offers a new version and changes to it as a whole', async ({ page, built, baseURL }, info) => {
  const folder = info.outputPath('site');
  await cp(built, folder, { recursive: true });
  const site = await serve(folder, baseURL!);
  try {
    await page.goto(site.address);
    await isStored(page);
    await expect(page.getByText('A new version of Spellseed is ready.')).toHaveCount(0);

    // The next release: another page, and a service worker that knows it.
    const edit = async (name: string, from: RegExp, to: string) => {
      const before = await readFile(join(folder, name), 'utf8');
      const after = before.replace(from, to);
      expect(after, name).not.toBe(before);
      await writeFile(join(folder, name), after);
    };
    await edit('index.html', /<html /, '<html data-release="next" ');
    await edit('sw.js', /("index\.html",\s*")\w+/, '$1anotherhash');
    await edit('sw.js', /(cacheName = prefix \+ ")\w+/, '$1anotherversion');
    await page.reload();
    await expect(page.getByText('A new version of Spellseed is ready.')).toBeVisible();
    await expect(page.locator('html')).not.toHaveAttribute('data-release', 'next');
    await page.getByRole('button', { name: 'Reload to use it' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-release', 'next');
    await expect(page.getByText('A new version of Spellseed is ready.')).toHaveCount(0);
    expect(await page.evaluate(() => caches.keys().then((keys) => keys.length))).toBe(1);
  } finally {
    await site.close();
  }
});
