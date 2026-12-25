import { openDisagreeing } from './disagreeing.ts';
import { EXAMPLE, expect, expectNoSidewaysScroll, goToPlace, openExample, openScreen, test } from './support.ts';
import { everyState } from './words-and-endings.ts';
import { everyRepair } from './troubled-dictionaries.ts';
import { openLetterDetails, openTroubledLetters, openTroubledTexts } from './troubled-texts.ts';

const sample = (page: import('@playwright/test').Page) => page.locator('.sample');

test('squiggles let go word by word, and can be seen again', async ({ page }) => {
  await page.goto('./');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Your language is not a spelling mistake.');
  const count = page.locator('.sample-count');
  await expect(count).toHaveText('36 of 36 words underlined');
  await expect(count).toHaveText(/^(1?\d|2[0-9]) of 36 words underlined$/);
  await expect(count).toHaveText('No words underlined');
  await expect(sample(page).locator('.squiggle:not([data-known])')).toHaveCount(0);
  await page.getByRole('button', { name: 'Show it again' }).click();
  await expect(count).toHaveText('36 of 36 words underlined');
});

test('shows a right-to-left language from right to left', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('button', { name: 'ئۇيغۇرچە' }).click();
  const text = page.locator('.sample-text');
  await expect(text).toHaveAttribute('lang', 'ug');
  await expect(text).toContainText('ھەممە ئادەم');
  const { first, second, margin, box } = await text.evaluate((element) => {
    const words = element.querySelectorAll('.squiggle');
    const sheet = element.closest('.sheet')!;
    return {
      first: words[0]!.getBoundingClientRect().left,
      second: words[1]!.getBoundingClientRect().left,
      margin: parseFloat(getComputedStyle(sheet, '::before').right),
      box: getComputedStyle(element).direction,
    };
  });
  expect(box).toBe('rtl');
  expect(first).toBeGreaterThan(second);
  // The margin line of the page is on the side where the lines begin.
  expect(margin).toBeLessThan(100);
});

test('the pieces of the story work', async ({ page }) => {
  await page.goto('./');
  const story = page.locator('.story');
  await story.getByRole('button', { name: 'Yes' }).click();
  await expect(story.locator('.odd-word-answer')).toContainText('is in the list now.');
  await expect(story.locator('.word .squiggle')).toHaveAttribute('data-known', 'true');
  await story.getByRole('button', { name: 'No', exact: true }).click();
  await expect(story.locator('.word .squiggle')).not.toHaveAttribute('data-known', 'true');
  const form = story.locator('.form').last();
  await expect(form).toHaveAttribute('aria-pressed', 'true');
  await form.click();
  await expect(form).toHaveAttribute('aria-pressed', 'false');
});

test('leads into the example project, and back to the same one', async ({ page }) => {
  await page.goto('./');
  await expect(page.getByRole('heading', { name: 'Your projects' })).toHaveCount(0);
  await page.getByRole('button', { name: EXAMPLE }).click();
  await expect(page).toHaveURL(/#\/project\/\w+\/words$/);
  const address = page.url();
  await page.getByRole('link', { name: 'Spellseed, all projects' }).click();
  await expect(page.getByRole('heading', { name: 'Your projects' })).toBeVisible();
  await page.getByRole('button', { name: EXAMPLE }).click();
  await expect(page).toHaveURL(address);
});

test('still for people who asked for less motion', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ reducedMotion: 'reduce', baseURL: baseURL! });
  const page = await context.newPage();
  await page.goto('./');
  const count = page.locator('.sample-count');
  await expect(count).toHaveText('36 of 36 words underlined');
  const seen = await page.evaluate(
    () =>
      new Promise<string[]>((resolve) => {
        const target = document.querySelector('.sample-count')!;
        const texts: string[] = [];
        new MutationObserver(() => {
          texts.push(target.textContent!);
          if (/^No /.test(target.textContent!)) resolve(texts);
        }).observe(target, { subtree: true, childList: true, characterData: true });
      }),
  );
  expect(seen).toEqual(['No words underlined']);
  await context.close();
});

test.describe('on the way from the network', () => {
  // Otherwise the browser may have put the file aside already.
  test.use({ serviceWorkers: 'block' });

  test('on a slow line the search waits for the list of languages', async ({ page }) => {
    let arrive = () => {};
    const line = new Promise<void>((resolve) => (arrive = resolve));
    await page.route(/\/languages-[^/]*\.js$/, async (route) => {
      const response = await route.fetch();
      // The code that searches the list may be in a file of the same name.
      if ((await response.text()).includes('Yoruba')) await line;
      await route.fulfill({ response });
    });
    await page.goto('./#/new');
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('combobox', { name: 'Which language?' }).fill('yor');
    await expect(dialog.getByText('Loading…')).toBeVisible();
    await expect(dialog.getByRole('option')).toHaveCount(0);
    arrive();
    await expect(dialog.getByRole('option').first()).toContainText('Yoruba');
  });
});

for (const width of [320, 390, 820, 1440]) {
  test(`fits at ${width} pixels`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    for (const name of ['front', 'new', 'kit', 'about', 'repair'] as const) {
      await openScreen(page, name);
      await expectNoSidewaysScroll(page);
    }
  });

  test(`all there is in Words and Endings fits at ${width} pixels`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await openExample(page);
    await everyState(page, () => expectNoSidewaysScroll(page));
  });

  test(`a project fits at ${width} pixels`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await openExample(page);
    for (const place of ['texts', 'letters', 'words', 'endings', 'try', 'home']) {
      await goToPlace(page, place);
      await page.evaluate(() => document.querySelectorAll('details').forEach((details) => (details.open = true)));
      await expectNoSidewaysScroll(page);
    }
    await goToPlace(page, 'try');
    await page.getByRole('textbox', { name: /^Your text in/ }).fill('zzyx '.repeat(12));
    await page.locator('.try-word').first().click();
    await expect(page.locator('.try-popover')).toBeVisible();
    await expectNoSidewaysScroll(page);
  });

  test(`texts and letters with something to say fit at ${width} pixels`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await openTroubledTexts(page);
    await expectNoSidewaysScroll(page);
    await openTroubledLetters(page);
    await openLetterDetails(page);
    await expectNoSidewaysScroll(page);
  });

  test(`repairing a dictionary fits at ${width} pixels`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await everyRepair(page, () => expectNoSidewaysScroll(page));
  });

  test(`differences fit at ${width} pixels`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await openDisagreeing(page);
    for (let settled = 0; settled < 6; settled++) {
      await expect(page.getByText(`${settled} of 6 settled`)).toBeVisible();
      await expectNoSidewaysScroll(page);
      await page.keyboard.press('1');
    }
  });
}

test('says when the languages were counted, and where that can be read', async ({ page }) => {
  await page.goto('./');
  const numbers = page.locator('section').filter({ has: page.getByRole('heading', { name: /More than 7,000 languages/ }) }).last();
  await expect(numbers).toContainText('In May 2021');
  await expect(numbers).toContainText('a dictionary for 635');
  await expect(numbers.getByRole('link', { name: 'SIL International' })).toHaveAttribute('href', /^https:/);
});

test('offers nothing that leads to the source code when its address is not known', async ({ page }) => {
  await page.goto('./');
  const others = page.locator('.others');
  await expect(others.getByRole('link', { name: 'Repair a dictionary' })).toBeVisible();
  // These tests build the page without an address.
  await expect(others.getByRole('heading', { level: 3 })).toHaveCount(1);
  await expect(others).not.toContainText('command line');
});

test('says in the language menu how much of the page is translated', async ({ page }) => {
  await page.goto('./');
  const options = page.locator('.language-menu select').first().locator('option');
  await expect(options.filter({ hasText: 'Français' })).toHaveText(/^Français \((draft|\d+%) translat(ion|ed)\)$/);
  await expect(options.filter({ hasText: 'English' })).toHaveText('English');
});
