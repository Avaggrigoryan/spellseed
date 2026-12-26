import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { openDisagreeing } from './disagreeing.ts';
import { expect, goToPlace, isComplete, openDetails, openExample, openScreen, switchLanguage, test } from './support.ts';
import { everyRepair } from './troubled-dictionaries.ts';
import { openLetterDetails, openTroubledLetters, openTroubledTexts } from './troubled-texts.ts';
import { everyState } from './words-and-endings.ts';

/** axe brings its own, newer copy of Playwright's types. */
type AxePage = ConstructorParameters<typeof AxeBuilder>[0]['page'];

// Not with a function: then the first test of each worker gets no more time than others.
test.slow(true, 'Each of them looks at everything on many pages.');

async function check(page: Page, where: string): Promise<void> {
  await isComplete(page);
  const { violations } = await new AxeBuilder({ page: page as unknown as AxePage }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']).analyze();
  const found = violations.map(({ id, nodes }) => `${where}: ${id} at ${nodes.map(({ target }) => target.join(' ')).join(', ')}`);
  expect(found).toEqual([]);
  // What browsers remember of a field, they know by its name or id. Only the name of the person may come from there.
  const kept = await page.locator('input:not([type=checkbox], [type=radio], [type=file]), textarea').evaluateAll((fields) =>
    (fields as HTMLInputElement[])
      .filter(({ id, name }) => id || name)
      .filter((field) => field.getAttribute('autocomplete') !== 'off')
      .map((field) => `${field.getAttribute('autocomplete')}, kept as "${field.name}": ${field.labels![0]?.textContent}`),
  );
  expect(kept, `${where}: fields that browsers remember`).toEqual(where === 'words, a name' ? [expect.stringMatching(/^name, kept as "name": Your name/)] : []);
}

for (const colorScheme of ['light', 'dark'] as const) {
  test.describe(`${colorScheme} colours`, () => {
    test.use({ colorScheme });

    test('screens outside a project', async ({ page }) => {
      await openScreen(page, 'front');
      await check(page, 'front');
      await expect(page.locator('.sample-count')).toHaveText('No words underlined');
      await check(page, 'front, released');
      for (const name of ['kit', 'about', 'repair'] as const) {
        await openScreen(page, name);
        await check(page, name);
      }
    });

    test('new project', async ({ page }) => {
      await page.goto('./#/new');
      const dialog = page.getByRole('dialog');
      await dialog.getByRole('combobox').fill('khmer');
      await expect(dialog.getByRole('option').first()).toBeVisible();
      await check(page, 'list open');
      await dialog.getByRole('option').first().click();
      await dialog.getByLabel('What do its speakers call it?').fill('');
      await dialog.getByRole('button', { name: 'Create it anyway' }).click();
      await check(page, 'with a warning and an error');
    });

    test('every place of a project', async ({ page }) => {
      await openExample(page);
      for (const place of ['texts', 'letters', 'words', 'endings', 'try', 'home']) {
        await page.goto(page.url().replace(/\w+$/, place));
        await expect(page.locator(`.tab[aria-current][href$="/${place}"]`)).toBeVisible();
        await check(page, place);
      }
      await page.getByRole('button', { name: 'Menu' }).click();
      await check(page, 'menu open');
      await page.keyboard.press('Escape');
      await switchLanguage(page, 'ar');
      await check(page, 'in Arabic');
    });

    test('all there is in Words and Endings', async ({ page }) => {
      await openExample(page);
      await everyState(page, (state) => check(page, state));
    });

    test('settling differences', async ({ page }) => {
      await openDisagreeing(page);
      for (let settled = 0; settled < 6; settled++) {
        await expect(page.getByText(`${settled} of 6 settled`)).toBeVisible();
        await check(page, `differences, ${settled} settled`);
        await page.keyboard.press('1');
      }
      await expect(page.getByRole('heading', { name: 'Everything is settled' })).toBeVisible();
      await check(page, 'differences, all settled');
    });

    test('repairing a dictionary', async ({ page }) => {
      await everyRepair(page, (state) => check(page, state));
    });

    test('texts and letters with everything there is to say about them', async ({ page }) => {
      await openTroubledTexts(page);
      await check(page, 'texts');
      const dialog = page.getByRole('dialog');
      for (const button of ['Edit details of “mix”', 'Paste text', 'Open it as a list of words']) {
        await page.getByRole('button', { name: button }).first().click();
        await expect(dialog.getByRole('button', { name: /^(Save|Add this text|Accept \d+ words?)$/ })).toBeVisible();
        await check(page, button);
        await page.keyboard.press('Escape');
        await expect(dialog).toHaveCount(0);
      }
      await openTroubledLetters(page);
      await openLetterDetails(page);
      await check(page, 'letters');
    });

    test('trying words, and taking the dictionary home', async ({ page }) => {
      await openExample(page);
      await goToPlace(page, 'try');
      await openWord(page);
      await check(page, 'try, a word open');
      await page.keyboard.press('Escape');
      await openDetails(page);
      await expect(page.locator('.report-number')).toBeVisible();
      await check(page, 'try, with the report');
      await goToPlace(page, 'home');
      await openDetails(page);
      await page.getByLabel('Version').fill('one');
      await page.getByLabel('Something else').check();
      await expect(page.getByText('“one” is not a version number.')).toBeVisible();
      await check(page, 'home, everything open');
    });
  });
}

/** Writes a word that is not in the list and opens it. */
async function openWord(page: Page): Promise<void> {
  await page.getByRole('textbox', { name: /^Your text in/ }).fill('zzyx zzyx');
  await expect(page.locator('.try-copy .squiggle').first()).toBeVisible();
  await page.keyboard.press('F7');
  await expect(page.getByRole('dialog', { name: 'zzyx' }).getByRole('button', { name: /^Add/ }).first()).toBeVisible();
}

test('things to press are large enough for a finger', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const small = async () => {
    await isComplete(page);
    return page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('button, a, select, input, summary, [role=option]')]
        // Links inside a sentence are as high as the line. WCAG leaves them out.
        .filter((element) => element.checkVisibility({ opacityProperty: false }) && !element.closest('p, li .reading, .steps, h3') && !element.matches('.skip-link'))
        .map((element) => ({ element, box: (element.closest('.choice') ?? element).getBoundingClientRect() }))
        .filter(({ box }) => box.height < 43.5 || box.width < 43.5)
        .map(({ element, box }) => `${element.className || element.tagName} ${element.textContent!.slice(0, 20)} ${Math.round(box.width)}×${Math.round(box.height)}`),
    );
  };
  for (const name of ['front', 'kit', 'new', 'about'] as const) {
    await openScreen(page, name);
    expect(await small(), name).toEqual([]);
  }
  await openExample(page);
  expect(await small(), 'project').toEqual([]);
  await goToPlace(page, 'try');
  await openWord(page);
  expect(await small(), 'try').toEqual([]);
  await goToPlace(page, 'home');
  await openDetails(page);
  expect(await small(), 'home').toEqual([]);
  await openDisagreeing(page);
  expect(await small(), 'differences').toEqual([]);
  await everyRepair(page, async (state) => expect(await small(), state).toEqual([]));
  await openExample(page);
  await everyState(page, async (state) => expect(await small(), state).toEqual([]));
  await openTroubledTexts(page);
  expect(await small(), 'texts').toEqual([]);
  await openTroubledLetters(page);
  await openLetterDetails(page);
  expect(await small(), 'letters').toEqual([]);
});
