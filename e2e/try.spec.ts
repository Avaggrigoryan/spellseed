import type { Page } from '@playwright/test';
import { createProject, defaultLanguage, newSource, type Decision, type Project } from '@spellseed/core';
import { expect, expectNoSidewaysScroll, goToPlace, isStored, makeProject, nextStop, openExample, openProject, reloadWhenSaved, serve, test } from './support.ts';

const YORUBA = { ...defaultLanguage('yo'), name: 'Yorùbá', englishName: 'Yoruba' };
const AZERI = { ...defaultLanguage('az-Arab'), name: 'تۆرکجه', englishName: 'South Azerbaijani' };

/** A project with one text and a yes to every word given. */
function projectOf(language: typeof YORUBA, texts: string[], words: string[]): Project {
  const project = createProject(language, { title: 'Ìwé' });
  project.sources = texts.map((text, index) => newSource({ title: `Text ${index + 1}`, text }, language));
  project.decisions = new Map(words.map((word): [string, Decision] => [word, { word, verdict: 'yes' }]));
  return project;
}

const yoruba = () => projectOf(YORUBA, ['Ilé wa dára. Ọjà náà tóbi. Ọmọ náà ń ṣeré.'], ['ilé', 'wa', 'dára', 'ọjà', 'náà', 'ọmọ']);

const box = (page: Page) => page.getByRole('textbox', { name: /^Your text in/ });
const result = (page: Page) => page.locator('.try-result > :not([data-hidden])');
const popover = (page: Page) => page.locator('.try-popover');
/** The words with a red line that can be seen. */
const underlined = (page: Page) => page.locator('.try-copy .squiggle:not(.is-held):not([data-known])');

async function clickOn(page: Page, word: string): Promise<void> {
  const mark = underlined(page).filter({ hasText: new RegExp(`^${word}$`) }).first();
  await mark.scrollIntoViewIfNeeded();
  const place = (await mark.boundingBox())!;
  await page.mouse.click(place.x + place.width / 2, place.y + place.height / 2);
  await expect(popover(page)).toBeVisible();
}

test.describe('writing', () => {
  test('a word gets its line when it is finished, not while it is being written', async ({ page }) => {
    await openProject(page, yoruba(), 'try');
    await expect(result(page)).toHaveText('Write something in Yorùbá, or paste it');
    await box(page).click();
    // The first answer takes longest: the dictionary has to be written for it.
    await page.keyboard.type('Ilé wa ');
    await expect(result(page)).toHaveText('All 2 words are in the list');
    await page.keyboard.type('dáraa');
    await expect(page.locator('.try-copy .is-held')).toHaveText('dáraa');
    await expect(underlined(page)).toHaveCount(0);
    await expect(result(page)).toHaveText('All 2 words are in the list');
    await page.keyboard.type(' ');
    await expect(underlined(page)).toHaveText(['dáraa']);
    await expect(result(page)).toHaveText('1 of 3 words is not in the list');
    // Or when the person stops to think.
    await page.keyboard.type('ojà');
    await expect(underlined(page)).toHaveCount(1);
    await expect(underlined(page)).toHaveText(['dáraa', 'ojà']);
  });

  test('a click brings words from the list, and the browser can take the change back', async ({ page }) => {
    await openProject(page, yoruba(), 'try');
    await box(page).fill('Ilé wa daraa ní ojà.\nỌjà náà daraa.');
    // Whoever comes back finds the text, in a new box without steps to take back. In WebKit on a Mac, undo would take back
    // fill() as well: there the system tells steps apart by real clicks and keys, and those of Playwright go past it.
    await goToPlace(page, 'home');
    await goToPlace(page, 'try');
    await clickOn(page, 'ojà');
    await expect(popover(page)).toContainText('This word is not in the list.');
    await expect(box(page)).toBeFocused();
    await popover(page).getByRole('button', { name: 'ọjà', exact: true }).click();
    await expect(box(page)).toHaveValue('Ilé wa daraa ní ọjà.\nỌjà náà daraa.');
    await expect(popover(page)).toHaveCount(0);
    await expect(box(page)).toBeFocused();
    await page.keyboard.press('ControlOrMeta+z');
    await expect(box(page)).toHaveValue('Ilé wa daraa ní ojà.\nỌjà náà daraa.');
    // The word is selected now. Clicking it works all the same, and clicking elsewhere closes what is open.
    await clickOn(page, 'ojà');
    await expect(box(page)).toBeFocused();
    // From here the keyboard leads into it, too.
    await page.keyboard.press('F7');
    await expect(popover(page)).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(popover(page)).toHaveCount(0);
    await clickOn(page, 'ojà');
    await page.getByRole('heading', { level: 1 }).click();
    await expect(popover(page)).toHaveCount(0);
  });

  test('everything works from the keyboard', async ({ page, browserName }) => {
    await openProject(page, yoruba(), 'try');
    await box(page).fill('Ilé waa ní ojà');
    await expect(underlined(page)).toHaveCount(3);
    await box(page).evaluate((element: HTMLTextAreaElement) => (element.focus(), element.setSelectionRange(0, 0)));
    await page.keyboard.press('F7');
    await expect(page.getByRole('dialog', { name: 'waa' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(box(page)).toBeFocused();
    expect(await box(page).evaluate((element: HTMLTextAreaElement) => element.value.slice(element.selectionStart, element.selectionEnd))).toBe('waa');
    await page.keyboard.press('F7');
    await expect(page.getByRole('dialog', { name: 'ní' })).toBeFocused();
    await page.keyboard.press('Escape');
    await page.keyboard.press('F7');
    const dialog = page.getByRole('dialog', { name: 'ojà' });
    await expect(dialog.getByRole('button', { name: 'ọjà', exact: true })).toBeVisible();
    await page.keyboard.press(nextStop(browserName));
    await expect(dialog.getByRole('button', { name: 'Close' })).toBeFocused();
    await page.keyboard.press(nextStop(browserName));
    await expect(dialog.getByRole('button', { name: 'ọjà', exact: true })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(box(page)).toHaveValue('Ilé waa ní ọjà');
    await expect(box(page)).toBeFocused();
    // The list beside the box leads to the word, too, and gets the focus back.
    const inList = page.locator('.try-side').getByRole('button', { name: 'waa' });
    await inList.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('dialog', { name: 'waa' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(inList).toBeFocused();
  });

  test('a word that is added counts everywhere at once, and can be taken back', async ({ page }) => {
    await openProject(page, yoruba(), 'try');
    await box(page).fill('Tóbi ni ilé náà, ó tóbi. TÓBI!');
    await expect(underlined(page)).toHaveText(['Tóbi', 'ni', 'ó', 'tóbi', 'TÓBI']);
    await clickOn(page, 'tóbi');
    await popover(page).getByRole('button', { name: 'Add “tóbi” to the word list', exact: true }).click();
    await expect(underlined(page)).toHaveText(['ni', 'ó']);
    const status = page.locator('.try-side').getByRole('status');
    await expect(status).toContainText('“tóbi” is in the word list now.');
    await status.getByRole('button', { name: 'Undo' }).click();
    await expect(underlined(page)).toHaveText(['Tóbi', 'ni', 'ó', 'tóbi', 'TÓBI']);
    await expect(status).toBeEmpty();

    // It is a decision like any other, and the text is still here after a look at the words.
    await clickOn(page, 'tóbi');
    await popover(page).getByRole('button', { name: 'Add “tóbi” to the word list', exact: true }).click();
    await goToPlace(page, 'words');
    await page.getByRole('button', { name: 'Menu' }).click();
    await page.getByRole('menuitem', { name: 'Undo' }).click();
    await goToPlace(page, 'try');
    await expect(box(page)).toHaveValue('Tóbi ni ilé náà, ó tóbi. TÓBI!');
    await expect(underlined(page)).toHaveText(['Tóbi', 'ni', 'ó', 'tóbi', 'TÓBI']);
  });

  test('a red line goes as soon as the word is added, however long the dictionary takes', async ({ page }) => {
    await page.addInitScript(() => {
      const post = Worker.prototype.postMessage as (...args: unknown[]) => void;
      Worker.prototype.postMessage = function (...args: unknown[]) {
        if ('isSlow' in window) setTimeout(() => post.apply(this, args), 60_000);
        else post.apply(this, args);
      };
    });
    await openProject(page, yoruba(), 'try');
    await box(page).fill('Tóbi ni ilé náà. TÓBI!');
    await clickOn(page, 'Tóbi');
    const add = popover(page).getByRole('button', { name: 'Add “tóbi” to the word list', exact: true });
    await expect(add).toBeVisible();
    await page.evaluate(() => Object.assign(window, { isSlow: true }));
    await add.click();
    await expect(underlined(page)).toHaveText(['ni']);
  });

  test('a name can be added with its capital only', async ({ page }) => {
    await openProject(page, yoruba(), 'try');
    await box(page).fill('Ọmọ náà wa ní Ìbàdàn');
    await clickOn(page, 'Ìbàdàn');
    const add = popover(page).getByRole('button', { name: /^Add/ });
    await expect(add).toHaveText(['Add “Ìbàdàn” to the word list', 'Add “ìbàdàn” to the word list']);
    await add.first().click();
    await box(page).fill('Ìbàdàn ìbàdàn');
    await expect(underlined(page)).toHaveText(['ìbàdàn']);
  });

  test('leaves an input method alone while it puts a word together', async ({ page, context, browserName }) => {
    test.skip(browserName !== 'chromium', 'Only Chromium lets a test play an input method.');
    await openProject(page, yoruba(), 'try');
    await box(page).click();
    await page.keyboard.type('Ilé ');
    const client = await context.newCDPSession(page);
    for (const text of ['o', 'oj', 'oja']) await client.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length });
    await expect(page.locator('.try-copy .is-held')).toHaveText('oja');
    // Longer than the pause that ends a word otherwise.
    await page.waitForTimeout(1800);
    await expect(underlined(page)).toHaveCount(0);
    await client.send('Input.insertText', { text: 'ọjà' });
    await page.keyboard.type(' ');
    await expect(box(page)).toHaveValue('Ilé ọjà ');
    await expect(result(page)).toHaveText('All 2 words are in the list');
  });

  test('puts in passages from the own texts, one after the other', async ({ page }) => {
    await openExample(page);
    await goToPlace(page, 'try');
    await page.getByRole('button', { name: 'Put in a passage from my texts' }).click();
    await expect(box(page)).not.toHaveValue('');
    const first = await box(page).inputValue();
    await expect(underlined(page).first()).toBeVisible();
    await expect(page.getByText('so it is an easy test')).toBeVisible();
    await page.getByRole('button', { name: 'Put in another passage' }).click();
    await expect(box(page)).not.toHaveValue(first);
    await page.getByRole('button', { name: 'Clear the box' }).click();
    await expect(box(page)).toHaveValue('');
    await expect(underlined(page)).toHaveCount(0);
  });
});

test('writes from right to left, whatever the interface does', async ({ page }) => {
  await openProject(page, projectOf(AZERI, ['کیتاب گؤزل‌دیر. آنا دیلی.'], ['کیتاب', 'آنا', 'دیلی']), 'try');
  await box(page).fill('کیتاب کیتابب آنا دیلی');
  await expect(box(page)).toHaveCSS('direction', 'rtl');
  await expect(underlined(page)).toHaveText(['کیتابب']);
  const mark = (await underlined(page).boundingBox())!;
  const area = (await box(page).boundingBox())!;
  // The second word stands near the right edge.
  expect(area.x + area.width - (mark.x + mark.width)).toBeLessThan(area.width / 3);
  await clickOn(page, 'کیتابب');
  const popup = (await popover(page).boundingBox())!;
  expect(Math.abs(popup.x + popup.width - (mark.x + mark.width))).toBeLessThan(3);
  await popover(page).getByRole('button', { name: 'کیتاب', exact: true }).click();
  await expect(box(page)).toHaveValue('کیتاب کیتاب آنا دیلی');
});

for (const [name, language, sentence] of [
  ['stacked accents', YORUBA, 'Gbogbo ènìyàn ni a bí ní òmìnira; iyì àti ẹ̀tọ́ kọ̀ọ̀kan sì dọ́gba. Wọ́n ní ẹ̀bùn  ti\tlàákàyè. '],
  ['right-to-left letters', AZERI, 'بوتون اینسانلار لیاقت و حاقلار باخیمیندان آزاد و برابر دوغولارلار. تۆرکجه‌نین گؤزل‌لیگی! '],
] as const) {
  test(`the lines stay under their words at every width: ${name}`, async ({ page }) => {
    await openProject(page, projectOf(language, [sentence], []), 'try');
    await box(page).fill(`${sentence.repeat(6)}\n\n${'w'.repeat(90)}\n${sentence}\n`);
    await expect(underlined(page).first()).toBeVisible();
    for (const width of [320, 375, 411, 600, 768, 1023, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      const [text, copy] = await page.evaluate(() => {
        const box = document.querySelector<HTMLElement>('.try-box')!;
        const copy = document.querySelector<HTMLElement>('.try-copy')!;
        // Both without their least height, so that each says how high its own lines are.
        box.style.blockSize = '0';
        copy.style.minBlockSize = '0';
        copy.style.alignSelf = 'start';
        const heights = [box.scrollHeight, copy.getBoundingClientRect().height];
        box.style.blockSize = copy.style.minBlockSize = copy.style.alignSelf = '';
        return heights as [number, number];
      });
      expect(text).toBeGreaterThan(200);
      expect(Math.abs(text - copy), `at ${width} pixels`).toBeLessThan(2);
      await expectNoSidewaysScroll(page);
    }
  });
}

test.describe('the real Hunspell', () => {
  test('runs under the strict content policy, in the worker', async ({ page }) => {
    const wasm = page.waitForResponse(/\.wasm$/);
    await openProject(page, yoruba(), 'try');
    const policy = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content');
    expect(policy).toContain("script-src 'self' 'wasm-unsafe-eval';");
    await box(page).fill('Ilé ile');
    // The fixture fails the test if the policy refused anything on the way.
    await expect(underlined(page)).toHaveText(['ile']);
    // "Not modified" is fine as well: the file may be there already, because the app is just storing all of them.
    expect((await wasm).status()).toBeLessThan(400);
    expect(await page.evaluate(() => performance.getEntriesByType('resource').some(({ name }) => name.endsWith('.wasm'))), 'not in the page itself').toBe(false);
  });

  test('works without a connection after the first visit, even if it was never used before', async ({ page, built, baseURL }) => {
    const site = await serve(built, baseURL!);
    await openProject(page, yoruba(), 'words', site.address);
    await isStored(page);
    const stored = await page.evaluate(async () => {
      const files: string[] = [];
      for (const name of await caches.keys()) for (const { url } of await (await caches.open(name)).keys()) files.push(url);
      return files;
    });
    expect(stored.filter((url) => url.endsWith('.wasm'))).toHaveLength(1);
    await site.close();
    await page.reload();
    await goToPlace(page, 'try');
    await box(page).fill('Ilé ile');
    await expect(underlined(page)).toHaveText(['ile']);
    await clickOn(page, 'ile');
    await expect(popover(page).getByRole('button', { name: 'ilé', exact: true })).toBeVisible();
  });
});

test.describe('the report', () => {
  const report = (page: Page) => page.getByRole('region', { name: 'How good is it?' });
  const SHORT = ['ilé', 'wa', 'ọjà', 'náà', 'ọmọ'];
  const LONG = ['gbogbo', 'ènìyàn', 'òmìnira', 'dọ́gba', 'wa'];
  /** 6,000 words that say nothing. */
  const longText = (words: string[]) => Array.from({ length: 6000 }, (_, index) => words[(index * 7 + (index >> 3)) % words.length]! + (index % 9 === 8 ? '.' : '')).join(' ');

  test('is there without asking, and says when it is out of date', async ({ page }) => {
    await openExample(page);
    await goToPlace(page, 'try');
    await expect(report(page).getByRole('heading', { name: 'Still a draft' })).toBeVisible();
    const known = Number(await page.locator('.report-number').textContent());
    expect(known).toBeGreaterThan(40);
    expect(known).toBeLessThan(90);
    await expect(report(page)).toContainText('A dictionary that knows fewer than 90 of 100 words stays a draft.');
    // The drawing shows as many red lines as the sentence below it says.
    const drawn = page.locator('.report-paper');
    const said = Number(/about (\d+)/.exec((await page.locator('.report-page figcaption').textContent())!)![1]);
    expect(Math.round(((100 - known) / 100) * 250) - said).toBeLessThanOrEqual(2);
    await expect(drawn.getByRole('img')).toHaveAccessibleName(`A page of 250 words. ${said} of them are underlined in red.`);
    // The curve can be read, too.
    await report(page).getByText('Show the curve as a table').click();
    const rows = report(page).getByRole('row');
    expect(await rows.count()).toBeGreaterThanOrEqual(5);
    await expect(rows.last()).toContainText('estimated');

    await expect(report(page).getByText('Something has changed')).toHaveCount(0);
    await box(page).fill('zzyx');
    await clickOn(page, 'zzyx');
    await popover(page).getByRole('button', { name: 'Add “zzyx” to the word list' }).click();
    await expect(report(page).getByText('Something has changed since this was measured.')).toBeVisible();
    await expect(page.locator('.report-number')).toHaveText(String(known));
    await report(page).getByRole('button', { name: 'Measure again' }).click();
    await expect(report(page).getByText('Something has changed')).toHaveCount(0);
    // Stored with the project: there at once the next time.
    await reloadWhenSaved(page);
    await expect(page.locator('.report-number')).toHaveText(String(known));
  });

  test('gives no number for less than 5,000 words, and says what is missing', async ({ page }) => {
    await openProject(page, yoruba(), 'try');
    await expect(report(page).getByRole('heading', { name: 'It is too early for a number' })).toBeVisible();
    await expect(report(page)).toContainText('You have 10 of 5,000 words. 4,990 are missing.');
    await expect(page.locator('.report-number')).toHaveCount(0);
    await report(page).getByRole('link', { name: 'Put in more text' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Texts' })).toBeVisible();
  });

  test('says that few texts flatter', async ({ page }) => {
    await openProject(page, projectOf(YORUBA, [longText(LONG)], LONG), 'try');
    await expect(report(page).getByRole('heading', { name: 'Very good' })).toBeVisible();
    await expect(report(page)).toContainText('Fewer than five of your texts are large enough to hide whole texts');
    await expect(report(page)).toContainText('that makes the number look better than it will be on a new text');
  });

  test('does not make up a share of slips when there was no word to try one in', async ({ page }) => {
    await openProject(page, projectOf(YORUBA, [longText(SHORT)], SHORT), 'try');
    await expect(report(page)).toContainText('This cannot be said yet');
    await expect(report(page)).not.toContainText('0 of 100 typing slips');
    await expect(report(page)).not.toContainText('10,000');
  });

  test('explains itself when there is no running text', async ({ page }) => {
    const project = yoruba();
    project.sharedCounts = new Map([['ilé', 4]]);
    project.sources = [];
    await openProject(page, project, 'try');
    await expect(report(page).getByRole('heading', { name: 'There is no text to measure with' })).toBeVisible();
    await box(page).fill('Ilé ile');
    await expect(underlined(page)).toHaveText(['ile']);
    await expect(page.getByRole('button', { name: 'Put in a passage from my texts' })).toHaveCount(0);
  });

  test('asks for a text first in an empty project', async ({ page }) => {
    await makeProject(page, 'yor');
    await goToPlace(page, 'try');
    await expect(page.getByRole('heading', { name: 'There is no dictionary to try yet' })).toBeVisible();
    await expect(box(page)).toHaveCount(0);
  });
});
