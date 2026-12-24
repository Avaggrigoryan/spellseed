import { cp, readFile, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import { extname, join } from 'node:path';
import { expect, openExample, test } from './support.ts';

const ready = (page: import('@playwright/test').Page) => page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));

test('opens without a connection, with the project in it', async ({ page, context }) => {
  await openExample(page);
  const count = await page.locator('.page-sheet-count').textContent();
  await ready(page);
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator('.page-sheet-count')).toHaveText(count!);
  // Also what this visit never asked for: another language and other screens.
  await page.locator('.language-menu select').filter({ visible: true }).selectOption('ar');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('الكلمات');
  await page.goto('./#/kit');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Component kit');
  expect(await page.evaluate(() => document.fonts.check('700 20px Andika'))).toBe(true);
});

const TYPES: Record<string, string> = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json',
};

function serveFolder(folder: string): Promise<Server> {
  const server = createServer((request, response) => {
    const path = new URL(request.url!, 'http://localhost').pathname;
    readFile(join(folder, path === '/' ? 'index.html' : path)).then(
      (body) => response.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'text/html' }).end(body),
      () => response.writeHead(404).end(),
    );
  });
  return new Promise((resolve) => server.listen(0, () => resolve(server)));
}

test('offers a new version and changes to it as a whole', async ({ page }, info) => {
  const folder = info.outputPath('site');
  await cp('apps/web/dist', folder, { recursive: true });
  const server = await serveFolder(folder);
  try {
    const site = `http://localhost:${(server.address() as { port: number }).port}/`;
    await page.goto(site);
    await ready(page);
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
    server.close();
  }
});
