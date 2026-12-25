import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join } from 'node:path';
import { test as base, expect, type Page } from '@playwright/test';
import { packProject, type Project } from '@spellseed/core';

export interface Options {
  /** The folder with the built app. */
  built: string;
  /**
   * With 500, every answer of the worker takes half a second longer, as on a slow computer, and whatever the page puts off
   * (timers, and drawing) comes after a tenth of a second at the earliest. E2E_SLOW=500 sets it for all tests.
   */
  delay: number;
}

/** Every test fails when the page reports an error: an exception, a refused resource, a broken rule of the content policy. */
export const test = base.extend<{ problems: string[] } & Options>({
  built: ['apps/web/dist', { option: true }],
  delay: [Number(process.env.E2E_SLOW ?? 0), { option: true }],
  context: async ({ context, delay }, use) => {
    if (delay > 0) {
      await context.addInitScript((milliseconds) => {
        const { requestAnimationFrame: request, setTimeout: start } = window;
        const late = milliseconds / 5;
        window.setTimeout = ((run: TimerHandler, time = 0, ...rest: unknown[]) => start(run, Math.max(time, late), ...rest)) as typeof setTimeout;
        const post = Worker.prototype.postMessage as (...args: unknown[]) => void;
        Worker.prototype.postMessage = function (...args: unknown[]) {
          start(() => post.apply(this, args), milliseconds);
        };
        const waiting = new Map<number, number>();
        let last = 0;
        window.requestAnimationFrame = (callback) => {
          const id = ++last;
          waiting.set(id, start(() => request((now) => waiting.delete(id) && callback(now)), late));
          return id;
        };
        window.cancelAnimationFrame = (id) => {
          clearTimeout(waiting.get(id));
          waiting.delete(id);
        };
      }, delay);
    }
    await use(context);
  },
  problems: [
    async ({ page }, use) => {
      const problems: string[] = [];
      page.on('pageerror', (error) => problems.push(`${error.name}: ${error.message}`));
      page.on('console', (message) => {
        if (message.type() === 'error') problems.push(message.text());
      });
      await use(problems);
      expect(problems).toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };

export const EXAMPLE = 'Try it with an invented language';

/** Opens the ready example project and waits until its page of text is there. */
export async function openExample(page: Page, address = './'): Promise<void> {
  await page.goto(address);
  await page.getByRole('button', { name: EXAMPLE }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Words' })).toBeVisible();
  await expect(page.getByRole('complementary', { name: 'The page' }).locator('.squiggle').first()).toBeAttached();
}

/** From now on the worker hears nothing until `release`, as when it is busy. Needs `holdable` before the page is opened. */
declare const hold: () => void;
declare const release: () => void;

export const holdable = (page: Page): Promise<unknown> =>
  page.addInitScript(() => {
    const post = Worker.prototype.postMessage as (...args: unknown[]) => void;
    let waiting: (() => void)[] | null = null;
    Worker.prototype.postMessage = function (...args: unknown[]) {
      if (waiting) waiting.push(() => post.apply(this, args));
      else post.apply(this, args);
    };
    Object.assign(window, {
      hold: () => (waiting = []),
      release: () => {
        const messages = waiting!;
        waiting = null;
        for (const send of messages) send();
      },
    });
  });

/** Does something while the worker is busy with something else, and something more before it answers. */
export async function whileBusy(page: Page, act: () => Promise<unknown>, more: () => Promise<unknown>): Promise<void> {
  await page.evaluate(() => hold());
  await act();
  await more();
  await page.evaluate(() => release());
}

/** The next time that the worker is asked this, something goes wrong. */
export const failNext = (page: Page, call: string): Promise<void> =>
  page.evaluate((wanted) => {
    const post = Worker.prototype.postMessage as (...args: unknown[]) => void;
    Worker.prototype.postMessage = function (...args: unknown[]) {
      const { id, name } = args[0] as { id: number; name?: string };
      if (name !== wanted) return post.apply(this, args);
      Worker.prototype.postMessage = post;
      const reply = { type: 'error', id, error: { name: 'RangeError', message: 'out of memory' } };
      setTimeout(() => this.dispatchEvent(new MessageEvent('message', { data: reply })));
    };
  }, call);

/** Opens a project from a file, as somebody does who got one, and goes to one of its places. */
export async function openProject(page: Page, project: Project, place = 'words', address = './'): Promise<void> {
  await page.goto(address);
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Open a saved project' }).click();
  await (await chooser).setFiles({ name: 'project.spellseed', mimeType: 'application/zip', buffer: Buffer.from(packProject(project)) });
  await page.waitForURL(/#\/project\//);
  await goToPlace(page, place);
}

export async function goToPlace(page: Page, place: string): Promise<void> {
  const tab = page.locator(`.tab[href$="/${place}"]`);
  await tab.click();
  await expect(tab).toHaveAttribute('aria-current', 'page');
}

/** Makes a project the way a visitor does and ends up at its texts. */
export async function makeProject(page: Page, search: string, ownName?: string): Promise<void> {
  await page.goto('./#/new');
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('combobox', { name: 'Which language?' }).fill(search);
  await dialog.getByRole('option').first().click();
  if (ownName) await dialog.getByLabel('What do its speakers call it?').fill(ownName);
  await dialog.getByRole('button', { name: /^Create/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Texts' })).toBeVisible();
}

/**
 * Loads the page again as soon as the last change is stored. Earlier than that the browser would ask a person whether to leave,
 * and Playwright answers for a test: yes. Then the change would be gone.
 */
export async function reloadWhenSaved(page: Page): Promise<void> {
  await expect(page.getByText('Saved on this device')).toBeVisible();
  await page.reload();
}

/** Chooses a language in the menu that is visible at this width. */
export async function switchLanguage(page: Page, tag: string): Promise<void> {
  await page.locator('.language-menu select').filter({ visible: true }).selectOption(tag);
  await expect(page.locator('html')).toHaveAttribute('lang', tag);
}

const SCREENS = { front: 'main .opening', new: 'dialog[open] [role=combobox]', kit: 'main.kit', about: 'main.about', repair: 'main.repair' };

/** Opens a screen outside a project and waits until it is there. A heading is no sign of that: the screen before has one, too. */
export async function openScreen(page: Page, name: keyof typeof SCREENS): Promise<void> {
  await page.goto(name === 'front' ? './#/' : `./#/${name}`);
  await expect(page.locator(SCREENS[name])).toBeVisible();
}

/**
 * Waits until nothing on the page says any more that something is coming. Whatever looks at a whole page once begins with this.
 * Otherwise it may see only "Loading…" or a bar, and pass.
 */
export async function isComplete(page: Page): Promise<void> {
  await expect(page.locator('.boot, .screen-wait')).toHaveCount(0);
  // The bars of these two screens are there to stay.
  await expect(page.locator('.progress:not(.kit *, .differences *)').filter({ visible: true })).toHaveCount(0);
}

/** Folds out everything on the page. */
export async function openDetails(page: Page): Promise<void> {
  await isComplete(page);
  await page.evaluate(() => document.querySelectorAll('details').forEach((details) => (details.open = true)));
}

/** Nothing sticks out at the side: neither of the page, nor of an open dialog, for which the page does not get any wider. */
export async function expectNoSidewaysScroll(page: Page): Promise<void> {
  await isComplete(page);
  const tooWide = await page.evaluate(() =>
    [document.documentElement, ...document.querySelectorAll('dialog[open]')]
      .filter((element) => element.scrollWidth > element.clientWidth)
      .map((element) => `${element.nodeName}: ${element.scrollWidth} in ${element.clientWidth}`),
  );
  expect(tooWide).toEqual([]);
}

const TYPES: Record<string, string> = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.wasm': 'application/wasm',
};

/** A website that is there for one test, under the same path as the one for all of them. It can change, and it can go away. */
export async function serve(folder: string, baseURL: string): Promise<{ address: string; close(): Promise<void> }> {
  const { pathname: top } = new URL(baseURL);
  const server = createServer((request, response) => {
    const { pathname } = new URL(request.url!, 'http://localhost');
    const file = pathname.startsWith(top) ? pathname.slice(top.length) || 'index.html' : 'not here';
    readFile(join(folder, file)).then(
      (body) => response.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'text/plain' }).end(body),
      () => response.writeHead(404).end(),
    );
  });
  await new Promise<void>((resolve) => server.listen(0, resolve));
  return {
    address: `http://localhost:${(server.address() as AddressInfo).port}${top}`,
    close: () =>
      new Promise((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections();
      }),
  };
}

/** Waits until the app has put everything aside that it needs without a connection. */
export const isStored = (page: Page) => page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));

/** The key that goes to the next link or button. In Safari on a Mac, Tab alone leaves them out unless somebody has changed that. */
export const nextStop = (browserName: string) => (browserName === 'webkit' && process.platform === 'darwin' ? 'Alt+Tab' : 'Tab');
