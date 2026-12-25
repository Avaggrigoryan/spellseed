import type { Page } from '@playwright/test';
import { expect, makeProject, openExample, test } from './support.ts';

/** Browsers that refuse something. Whatever it is: people hear of it, and no work goes without a word. */

/** Makes the browser refuse to write, as it does when its storage is full: after a while. `window.isFull = false` gives room again. */
const fillStorage = (page: Page) =>
  page.evaluate(() => {
    const flags = window as unknown as { isFull: boolean };
    flags.isFull = true;
    for (const name of ['put', 'add'] as const) {
      const real = IDBObjectStore.prototype[name];
      IDBObjectStore.prototype[name] = function (this: IDBObjectStore, ...args: [unknown]) {
        const request = real.apply(this, args);
        if (flags.isFull) {
          const { transaction } = this;
          const error = new DOMException('The quota has been exceeded.', 'QuotaExceededError');
          Object.defineProperty(transaction, 'error', { value: error, configurable: true });
          request.addEventListener('success', () => transaction.abort());
        }
        return request;
      };
    }
  });
const makeRoom = (page: Page) => page.evaluate(() => void ((window as unknown as { isFull: boolean }).isFull = false));

const accept = (page: Page) => page.getByRole('main').getByRole('button', { name: 'Yes', exact: true }).click();
const note = (page: Page) => page.getByRole('main').getByRole('alert');

test('a full storage: says so, keeps the work, and stores it once there is room', async ({ page }) => {
  await openExample(page);
  await fillStorage(page);
  const word = (await page.locator('.ask-word').textContent())!;
  await accept(page);
  await expect(note(page)).toContainText('This browser refused to store the last changes (The quota has been exceeded.)');
  // The same note all the time. When it comes and goes, everything below it moves with every answer.
  const same = await note(page).elementHandle();
  for (let answer = 0; answer < 3; answer++) {
    await accept(page);
    await page.evaluate(() => new Promise((done) => setTimeout(done, 200)));
    expect(await same!.evaluate((element) => element.isConnected)).toBe(true);
  }
  await note(page).getByRole('button', { name: 'Try again' }).click();
  await expect(page.locator('.toast').filter({ hasText: 'Not saved' })).toBeVisible();
  const download = page.waitForEvent('download');
  await note(page).getByRole('button', { name: 'Save as a file' }).click();
  expect((await download).suggestedFilename()).toMatch(/\.spellseed$/);

  // Leaving the project does not lose it.
  await page.getByRole('link', { name: 'Spellseed, all projects' }).click();
  await expect(page.getByText('1 project could not be stored in this browser.')).toBeVisible();
  await page.goBack();
  await expect(note(page)).toBeVisible();
  await expect(page.locator('.ask-word')).not.toHaveText(word);

  await makeRoom(page);
  await note(page).getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByText('Saved on this device')).toBeVisible();
  await expect(note(page)).toHaveCount(0);
  await page.reload();
  await expect(page.locator('.ask-word')).toBeVisible();
  await expect(page.locator('.ask-word')).not.toHaveText(word);
});

test('a browser that lets pages store nothing: everything works, with a warning', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'indexedDB', { get: () => { throw new DOMException('Not here.', 'SecurityError'); } });
    Object.defineProperty(window, 'localStorage', { get: () => { throw new DOMException('Not here.', 'SecurityError'); } });
  });
  await makeProject(page, 'yoruba');
  await expect(note(page)).toContainText('This browser does not let pages store anything');
  await page.getByRole('link', { name: 'Spellseed, all projects' }).click();
  await expect(page.getByText('Projects are gone when you close the page.')).toBeVisible();
  // The browser asks before it leaves the page. It does so before closing it, too, but then WebKit waits only 50 ms for the
  // page to answer. While other tests run, that can be too short.
  const asked = page.waitForEvent('dialog');
  const left = page.reload();
  const dialog = await asked;
  expect(dialog.type()).toBe('beforeunload');
  await dialog.accept();
  await left;
});

test('a second window takes over, and the first one says so', async ({ page, context }) => {
  await openExample(page);
  const second = await context.newPage();
  await second.goto(page.url());
  await expect(second.locator('.ask-word')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'This project is open in another window' })).toBeVisible();
  await accept(second);
  await expect(second.getByText('Saved on this device')).toBeVisible();
  const next = await second.locator('.ask-word').textContent();
  await page.getByRole('button', { name: 'Continue here' }).click();
  await expect(page.locator('.ask-word')).toHaveText(next!);
  await expect(second.getByRole('heading', { name: 'This project is open in another window' })).toBeVisible();
});

test('a second window takes over what the first one could not store', async ({ page, context }) => {
  await openExample(page);
  await fillStorage(page);
  await accept(page);
  await expect(note(page)).toBeVisible();
  const second = await context.newPage();
  await second.goto(page.url());
  await expect(page.getByText('This one could not store its last changes.')).toBeVisible();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save as a file' }).click();
  expect((await download).suggestedFilename()).toMatch(/\.spellseed$/);
});

/** Spoils what is stored of all projects, with the program out of the way. */
async function spoil(page: Page, change: 'changes' | 'snapshots'): Promise<void> {
  await page.evaluate(
    (table) =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open('spellseed');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const transaction = open.result.transaction([table, 'summaries'], 'readwrite');
          transaction.oncomplete = () => resolve();
          transaction.objectStore('summaries').getAllKeys().onsuccess = ({ target }) => {
            const [id] = (target as IDBRequest<IDBValidKey[]>).result;
            if (table === 'changes') transaction.objectStore(table).add({ id, change: { decisions: [null] } });
            else transaction.objectStore(table).put({ language: null }, id!);
          };
        };
      }),
    change,
  );
}

test('a damaged project: says so, and gives back what can still be read', async ({ page }) => {
  await openExample(page);
  await expect(page.getByText('Saved on this device')).toBeVisible();
  const address = page.url();
  await page.goto('./#/');
  await spoil(page, 'changes');
  await page.goto(address);
  await expect(page.getByRole('heading', { name: 'This project cannot be opened' })).toBeVisible();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save what can still be read' }).click();
  expect((await download).suggestedFilename()).toMatch(/\.spellseed$/);
  await page.getByRole('link', { name: 'Go to your projects' }).click();
  await spoil(page, 'snapshots');
  await page.goto(address);
  await page.getByRole('button', { name: 'Save what can still be read' }).click();
  await expect(page.getByText('Nothing in it can be read any more.')).toBeVisible();
});

test('a browser that is too old hears what it needs', async ({ page }) => {
  await page.addInitScript(() => Reflect.deleteProperty(Intl, 'Segmenter'));
  await page.goto('./');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('This browser cannot run Spellseed');
});

test('a mistake in the program: says so, and the rest goes on', async ({ page, problems }) => {
  await openExample(page);
  await fillStorage(page);
  await accept(page);
  await expect(note(page)).toBeVisible();
  await page.evaluate(() => {
    const real = Intl.NumberFormat;
    Object.assign(window, { realNumberFormat: real });
    Intl.NumberFormat = function () { throw new Error('made to fail'); } as never;
  });
  await page.goto(page.url().replace(/\w+$/, 'try'));
  await expect(page.getByRole('heading', { name: 'Spellseed came to a halt here' })).toBeVisible();
  await expect(page.getByText('(made to fail)')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Save as a file' })).toBeVisible();
  await page.evaluate(() => {
    Intl.NumberFormat = (window as unknown as { realNumberFormat: typeof Intl.NumberFormat }).realNumberFormat;
  });
  await page.goto('./#/repair');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Repair a dictionary');
  problems.length = 0;
});

test('two quick presses make one project', async ({ page }) => {
  await page.goto('./#/new');
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('combobox', { name: 'Which language?' }).fill('yoruba');
  await dialog.getByRole('option').first().click();
  await dialog.getByRole('button', { name: /^Create/ }).dblclick();
  await expect(page.getByRole('heading', { level: 1, name: 'Texts' })).toBeVisible();
  await page.getByRole('link', { name: 'Spellseed, all projects' }).click();
  await expect(page.locator('.project')).toHaveCount(1);
});
