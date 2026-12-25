import type { Page } from '@playwright/test';
import { openDisagreeing } from './disagreeing.ts';
import { expect, makeProject, openExample, openScreen, switchLanguage, test } from './support.ts';
import { everyRepair } from './troubled-dictionaries.ts';
import { openLetterDetails, openTroubledLetters, openTroubledTexts } from './troubled-texts.ts';
import { everyState } from './words-and-endings.ts';

test('speaks the language of the browser', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ locale: 'es-PE', baseURL: baseURL! });
  const page = await context.newPage();
  await page.goto('./');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Su lengua no es una falta de ortografía.');
  await context.close();
});

test('switches to Arabic, turns around, and remembers it', async ({ page }) => {
  await openExample(page);
  await switchLanguage(page, 'ar');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('الكلمات');
  const { sheet, main } = await page.evaluate(() => ({
    sheet: document.querySelector('.page-sheet')!.getBoundingClientRect().left,
    main: document.querySelector('.workspace-main')!.getBoundingClientRect().left,
  }));
  expect(sheet).toBeLessThan(main);
  // The text itself still runs from left to right.
  await expect(page.locator('.page-sheet .sheet')).toHaveCSS('direction', 'ltr');
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('الكلمات');
  await switchLanguage(page, 'fr');
  await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Mots');
});

test.describe('without what the browser has put aside', () => {
  // After the first moments every translation is on the device.
  test.use({ serviceWorkers: 'block' });

  test('stays as it is when a translation cannot be fetched', async ({ page, problems }) => {
    await page.goto('./');
    await page.route('**/assets/*.js', (route) => route.abort());
    await page.locator('.language-menu select').selectOption('fr');
    await expect(page.getByText('The texts for this language could not be loaded.')).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    // The refused files are the point of this test.
    problems.length = 0;
  });
});

/** What stands on the page and is neither between ⟦ and ⟧ nor the user's own. */
const untranslatedIn = (page: Page) =>
  page.evaluate(() => {
    const found: string[] = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let open = 0;
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const text = node.textContent!;
      // The user's own words, names and numbers are nobody's to translate.
      const isTheirs = node.parentElement!.closest('[translate=no], option, script, style, [lang]:not(html), code');
      if (open === 0 && !text.includes('⟦') && /\p{L}{2}/u.test(text) && !isTheirs) found.push(text);
      open += (text.match(/⟦/g)?.length ?? 0) - (text.match(/⟧/g)?.length ?? 0);
    }
    return found;
  });

test('has no text that translators cannot reach', async ({ page }) => {
  // The made-up language puts every translatable text between ⟦ and ⟧.
  await page.goto('./#/kit');
  await switchLanguage(page, 'en-XA');
  const untranslated = () => untranslatedIn(page);
  await page.goto('./#/');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('⟦');
  expect(await untranslated()).toEqual([]);
  await page.locator('.opening-actions .button-large').last().click();
  await expect(page.locator('.page-sheet .squiggle').first()).toBeAttached();
  for (const place of ['texts', 'letters', 'words', 'endings', 'try', 'home']) {
    await page.goto(page.url().replace(/\w+$/, place));
    await expect(page.locator(`.tab[aria-current][href$="/${place}"]`)).toBeVisible();
    expect(await untranslated(), place).toEqual([]);
  }
  // What only shows up once there is something to say.
  await page.goto(page.url().replace(/\w+$/, 'try'));
  await expect(page.locator('.report-number')).toBeVisible();
  await page.locator('.try-box').fill('zzyx');
  await page.locator('.try-word').first().click();
  await expect(page.locator('.try-popover-add button').first()).toBeVisible();
  expect(await untranslated(), 'try, a word open').toEqual([]);
  await page.locator('.try-popover-add button').first().click();
  await expect(page.locator('.try-added')).toBeVisible();
  expect(await untranslated(), 'try, a word added').toEqual([]);
  for (const name of ['new', 'repair', 'about'] as const) {
    await openScreen(page, name);
    expect(await untranslated(), name).toEqual([]);
  }
});

test('has no such text in Words and Endings, whatever they show', async ({ page }) => {
  await page.goto('./#/kit');
  await switchLanguage(page, 'en-XA');
  await page.goto('./#/');
  await page.locator('.opening-actions .button-large').last().click();
  await expect(page.locator('.ask-word')).toBeVisible();
  await everyState(page, async (state) => expect(await untranslatedIn(page), state).toEqual([]));
});

test('has no such text among differences either', async ({ page }) => {
  await openDisagreeing(page);
  const address = page.url();
  await expect(page.getByText('Saved on this device')).toBeVisible();
  await page.goto('./#/kit');
  await switchLanguage(page, 'en-XA');
  await page.goto(address);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('⟦');
  for (let settled = 0; settled < 6; settled++) {
    // Beside it there may be another one, for work whose end nobody knows.
    await expect(page.locator('[role=progressbar][aria-valuenow]')).toHaveAttribute('aria-valuenow', String(Math.floor((settled / 6) * 100)));
    expect(await untranslatedIn(page), `${settled} settled`).toEqual([]);
    await page.keyboard.press('1');
  }
  await expect(page.locator('.finished')).toBeVisible();
  expect(await untranslatedIn(page), 'all settled').toEqual([]);
});

test('has no such text when a dictionary is repaired', async ({ page }) => {
  await page.goto('./#/kit');
  await switchLanguage(page, 'en-XA');
  // The names of languages and alphabets come from the browser.
  await everyRepair(page, async (state) => {
    expect((await untranslatedIn(page)).filter((text) => !/^(Cyrillic|Latin|Latin, Cyrillic|Cyrillic, Latin)$/.test(text.trim())), state).toEqual([]);
  });
});

/** Only the page of components offers it. */
async function inPseudoLanguage(page: Page): Promise<void> {
  // What was said before stays in the language it was said in, and passes.
  await expect(page.locator('.toast')).toHaveCount(0, { timeout: 8000 });
  const address = page.url();
  await page.goto('./#/kit');
  await switchLanguage(page, 'en-XA');
  await page.goto(address);
  await expect(page.locator('.tab[aria-current]')).toContainText('⟦');
}

test('has no such text in what can be odd about texts and letters', async ({ page }) => {
  await openTroubledTexts(page);
  await inPseudoLanguage(page);
  // The texts of a place can come a moment after its frame.
  await expect.poll(() => untranslatedIn(page), 'texts').toEqual([]);
  const dialog = page.getByRole('dialog');
  for (const opener of ['.text-row-actions button', '.texts-add .row button:nth-of-type(2)', '.texts-add .row button:nth-of-type(3)']) {
    await page.locator(opener).first().click();
    await expect(dialog).toContainText('⟦');
    expect(await untranslatedIn(page), opener).toEqual([]);
    await page.keyboard.press('Escape');
  }
  await switchLanguage(page, 'en');
  await openTroubledLetters(page);
  await inPseudoLanguage(page);
  await openLetterDetails(page);
  // The names of alphabets come from the browser, in the language of the interface.
  const names = ['Latin', 'Cyrillic'];
  expect((await untranslatedIn(page)).filter((text) => !names.includes(text)), 'letters').toEqual([]);
});

test("a right-to-left project in a left-to-right interface", async ({ page }) => {
  await makeProject(page, 'uyghur');
  await expect(page.locator('.page-sheet .sheet')).toHaveCSS('direction', 'rtl');
  await expect(page.locator('.workspace-title bdi')).toHaveAttribute('dir', 'rtl');
  await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
});
