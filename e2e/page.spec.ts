import type { Page } from '@playwright/test';
import { createProject, defaultLanguage, newSource } from '@spellseed/core';
import { expect, holdable, makeProject, openExample, openProject, switchLanguage, test, whileBusy } from './support.ts';

const thePage = (page: Page) => page.getByRole('complementary', { name: 'The page' });
const underlined = (page: Page) => thePage(page).locator('a.page-word[href]');
const count = async (page: Page) => Number(/^[\d,]+/.exec(await thePage(page).locator('.page-sheet-count').innerText())![0].replace(',', ''));

test('an underlined word leads to that word', async ({ page }) => {
  await openExample(page);
  await page.getByRole('link', { name: 'Letters', exact: true }).click();
  const word = underlined(page).nth(2);
  const text = (await word.innerText()).toLowerCase();
  await word.click();
  await expect(page.getByRole('heading', { level: 1, name: 'Words' })).toBeVisible();
  expect(decodeURIComponent(new URL(page.url()).hash).toLowerCase()).toContain(`/words?word=${text}`);
});

test('the words are one stop for the Tab key, and the arrows go from one to the next', async ({ page }) => {
  await openExample(page);
  await page.getByRole('link', { name: 'Letters', exact: true }).click();
  const words = underlined(page);
  await expect(words.first()).toBeVisible();
  await expect(thePage(page).locator('a.page-word[tabindex="0"]')).toHaveCount(1);
  await words.first().focus();
  await page.keyboard.press('ArrowRight');
  await expect(words.nth(1)).toBeFocused();
  await page.keyboard.press('End');
  await expect(words.last()).toBeFocused();
  await page.keyboard.press('Home');
  await expect(words.first()).toBeFocused();
});

test('the arrows follow the direction of the writing', async ({ page }) => {
  await makeProject(page, 'uig', 'ئۇيغۇرچە');
  await page.getByRole('button', { name: 'Paste text' }).click();
  await page.getByRole('dialog').getByLabel('The text').fill('ھەممە ئادەم زانىدىنلا ئەركىن، ئىززەت-ھۆرمەت ۋە ھوقۇقتا باپباراۋەر بولۇپ تۇغۇلغان.');
  await page.getByRole('button', { name: 'Add this text' }).click();
  await underlined(page).first().focus();
  await page.keyboard.press('ArrowLeft');
  await expect(underlined(page).nth(1)).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(underlined(page).first()).toBeFocused();
});

test('when a word becomes known its line lets go, the count follows, and undo brings both back', async ({ page }) => {
  await openExample(page);
  await page.getByRole('link', { name: 'Letters', exact: true }).click();
  await expect(underlined(page).first()).toBeVisible();
  const before = await count(page);
  // The same element before and after: only so can the line straighten and fade.
  const first = await underlined(page).first().elementHandle();
  await first!.click();
  await page.getByRole('button', { name: /^Yes/ }).first().click();
  await expect.poll(() => count(page)).toBeLessThan(before);
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(() => count(page)).toBe(before);
});

test('another passage can be asked for, and stays until another word is asked about', async ({ page }) => {
  const text = thePage(page).locator('.page-sheet-text');
  const here = thePage(page).locator('[data-here]').first();
  await openExample(page);
  await expect(page.locator('.ask-word')).toBeVisible();
  // The first time before the page has turned to the word that is asked about.
  for (const turned of [false, true]) {
    if (turned) {
      await page.locator('.ask-answers').getByRole('button', { name: 'Later' }).click();
      await expect(here).toBeVisible();
    }
    const before = await text.innerText();
    await thePage(page).getByRole('button', { name: 'Show another passage' }).click();
    await expect.poll(() => text.innerText()).not.toBe(before);
    const asked = await text.innerText();
    // By then it would have turned back.
    await page.waitForTimeout(2500);
    expect(await text.innerText()).toBe(asked);
  }
});

test('another passage is one that was not there, also when there are only two', async ({ page }) => {
  const language = defaultLanguage('yo');
  const text = `${'Ilé ọmọ ìwé. '.repeat(130)}Ilé bàtà ọmọ.`;
  await openProject(page, { ...createProject(language, { title: 'Ìwé' }), sources: [newSource({ title: 'Ọ̀kan', text }, language)] });
  await expect(page.locator('.ask-word')).toHaveText('bàtà');
  const here = thePage(page).locator('[data-here]');
  await expect(here).toHaveText('bàtà');
  await thePage(page).getByRole('button', { name: 'Show another passage' }).click();
  await expect(here).toHaveCount(0);
});

test('on a phone the page folds away again when a word is chosen', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 664 });
  await openExample(page);
  await expect(page.locator('.ask-word')).toBeVisible();
  await page.getByRole('button', { name: 'Show the page' }).click();
  // The passage with that word has to come first.
  await expect(thePage(page).locator('[data-here]').first()).toBeVisible();
  await underlined(page).last().click();
  await expect(page.getByRole('button', { name: 'Show the page' })).toBeVisible();
  await expect(thePage(page).locator('.page-sheet-text')).toBeHidden();
  await expect(page.locator('.ask-word')).toBeInViewport({ ratio: 1 });
});

test('unfolded on a phone, the page shows no other passage before the one with the word', async ({ page }) => {
  await holdable(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await openExample(page);
  await expect(page.locator('.ask-word')).toBeVisible();
  const here = thePage(page).locator('[data-here]');
  await expect(here).toHaveCount(0);
  const text = thePage(page).locator('.page-sheet-text');
  await whileBusy(page, () => page.getByRole('button', { name: 'Show the page' }).click(), () => expect(text).toBeHidden());
  await expect(text).toBeVisible();
  await expect(here.first()).toBeInViewport();
});

test('unfolded on a phone, the page keeps its height when it is turned', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openExample(page);
  await page.getByRole('button', { name: 'Show the page' }).click();
  const height = () => thePage(page).evaluate((element) => element.getBoundingClientRect().height);
  const text = thePage(page).locator('.page-sheet-text');
  await expect(text).toBeVisible();
  const before = await height();
  for (let turn = 0; turn < 3; turn++) {
    const passage = await text.innerText();
    // Until a word is asked about that stands on another page.
    await expect(async () => {
      await page.locator('.ask-answers').getByRole('button', { name: 'No' }).click();
      await expect(text).not.toHaveText(passage, { timeout: 2000 });
    }).toPass();
    expect(await height()).toBe(before);
  }
});

for (const [tag, width] of [['fr', 360], ['ru', 320], ['es', 320]] as const) {
  test(`unfolded on a phone, the page has room for what it says after every “No”: ${tag} at ${width} pixels`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    const language = defaultLanguage('yo');
    const text = [...'bdfgjklmnprst'].map((letter) => `${letter}áá`).join(' ');
    await openProject(page, { ...createProject(language, { title: 'Ìwé' }), sources: [newSource({ title: 'Ìwé', text }, language)] });
    await switchLanguage(page, tag);
    await page.locator('.page-sheet-fold').click();
    await expect(page.locator('.page-sheet [data-here]').first()).toBeVisible();
    const refused = page.locator('.page-sheet-refused');
    const height = () => refused.evaluate((element) => element.getBoundingClientRect().height);
    const before = await height();
    for (let count = 1; count <= 12; count++) {
      await page.locator('.ask-answers button').nth(1).click();
      await expect(refused.locator('> :not([data-hidden])')).toContainText(String(count));
      await expect(refused).toBeVisible();
      expect(await height(), `${count} times`).toBe(before);
    }
  });
}

test('a word can be chosen from anywhere, and again after something else', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 660 });
  await openExample(page);
  await expect(page.locator('.ask-word')).toBeVisible();
  // It turns to the word that is asked about, and somebody who chose one before that would get another.
  await expect(thePage(page).locator('[data-here]').first()).toBeVisible();
  const chosen = underlined(page).nth(3);
  const text = await chosen.innerText();
  // Its question stands far above.
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
  await expect(page.locator('.ask-word')).not.toBeInViewport();
  for (const elsewhere of [() => page.getByRole('button', { name: 'All words' }).click(), () => Promise.resolve()]) {
    await chosen.click();
    await expect(page.locator('.ask-word')).toHaveText(text, { ignoreCase: true });
    await expect(page.locator('.ask-word')).toBeInViewport({ ratio: 1 });
    await elsewhere();
  }
});
