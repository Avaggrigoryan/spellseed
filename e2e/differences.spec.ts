import { mergeProjects } from '@spellseed/core';
import { hers, mergeCopy, mine, openDisagreeing } from './disagreeing.ts';
import { expect, openProject, test } from './support.ts';

const heading = 'Settle differences';

test('settles every kind of difference with one key each, and says when it is done', async ({ page }) => {
  await openDisagreeing(page);
  const main = page.getByRole('main');
  await expect(main).toContainText('“bisi.spellseed” is part of this project now. On 6 points it says something else than yours.');
  await expect(main.getByRole('progressbar', { name: '0 of 6 settled' })).toHaveAttribute('aria-valuenow', '0');

  // A word one accepts and the other refuses. The page at the side follows at once.
  await expect(main.locator('.ask-word')).toHaveText('làákàyè');
  await expect(main.locator('.word-sentences mark')).toHaveText('làákàyè');
  await expect(main.locator('.side').first()).toContainText('From this project');
  await expect(main.locator('.side').last()).toContainText('From “bisi.spellseed”');
  const onPage = page.locator('.page-sheet .squiggle', { hasText: 'làákàyè' });
  await expect(onPage).not.toHaveAttribute('data-known');
  await page.keyboard.press('1');
  await expect(onPage).toHaveAttribute('data-known');
  await expect(main.getByText('1 of 6 settled')).toBeVisible();
  await expect(main.locator('.ask-last')).toContainText('làákàyè: settled.');

  // Two corrections of the same word.
  await expect(main.getByRole('heading', { name: 'How should this be written?' })).toBeVisible();
  await expect(main.getByRole('button', { name: 'No, it should be won' })).toBeVisible();
  await main.getByRole('button', { name: 'No, it should be wọ́n' }).click();

  // Who said it, when, and why.
  await expect(main.locator('.ask-word')).toHaveText('ẹ̀tọ́');
  await expect(main.locator('.side').first()).toContainText('Adé, Jan 2, 2026');
  await expect(main.locator('.side').last()).toContainText('as in the school book');
  await page.keyboard.press('2');

  await expect(main.getByRole('heading', { name: 'Does this word take these endings?' })).toBeVisible();
  await expect(main.locator('.side-forms')).toHaveText('ìyákùnrinìyábìnrin');
  await main.getByRole('button', { name: 'Yes, these forms' }).click();

  await expect(main.getByText('Title of the dictionary')).toBeVisible();
  await main.getByRole('button', { name: 'Take this one Ìwé atúmọ̀ èdè' }).click();
  await expect(page.locator('.workspace-title')).toHaveText('Ìwé atúmọ̀ èdè');

  await expect(main.getByRole('heading', { name: 'Two different texts had the same name' })).toBeVisible();
  await page.keyboard.press('3');

  await expect(main.getByRole('heading', { name: 'Everything is settled' })).toBeVisible();
  await expect(main.getByText('6 of 6 settled')).toBeVisible();
  await page.getByRole('button', { name: 'Menu' }).click();
  await expect(page.getByRole('menuitem', { name: /^Settle/ })).toHaveCount(0);
  await page.keyboard.press('Escape');

  // The decisions are where people find them otherwise.
  await main.getByRole('link', { name: 'Go to the words' }).click();
  await expect(page.locator('.page-sheet .squiggle[data-known]', { hasText: 'làákàyè' })).toBeAttached();
});

test('works with Tab and Enter alone and keeps its place', async ({ page }) => {
  await openDisagreeing(page);
  const first = page.locator('.side .button').first();
  await first.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByText('1 of 6 settled')).toBeVisible();
  await expect(first).toBeFocused();
  for (let i = 2; i <= 6; i++) {
    await page.keyboard.press('Enter');
    await expect(page.getByText(`${i} of 6 settled`)).toBeVisible();
  }
  await expect(page.getByRole('heading', { name: 'Everything is settled' })).toBeFocused();
});

test('puts off, takes back, and settles the rest in one step', async ({ page }) => {
  await openDisagreeing(page);
  const main = page.getByRole('main');
  await page.keyboard.press('l');
  await expect(main.locator('.ask-word')).toHaveText('wọn');
  await expect(main.getByText('0 of 6 settled')).toBeVisible();

  await main.getByRole('button', { name: 'Take all 5 answers from “bisi.spellseed”' }).click();
  await expect(main.getByText('5 of 6 settled')).toBeVisible();
  await expect(main.locator('.ask-last')).toContainText('5 differences are settled.');
  await main.locator('.ask-last').getByRole('button', { name: 'Undo' }).click();
  await expect(main.getByText('0 of 6 settled')).toBeVisible();

  await main.getByRole('button', { name: 'Take all 5 answers of this project' }).click();
  await page.keyboard.press('l');
  await expect(main.getByRole('heading', { name: '1 difference is left' })).toBeVisible();
  await main.getByRole('button', { name: 'Look at them again' }).click();
  await expect(main.getByRole('heading', { name: 'Two different texts had the same name' })).toBeVisible();
  await main.getByRole('button', { name: /^Keep only this text Ìtàn, 5 words/ }).click();
  await expect(main.getByRole('heading', { name: 'Everything is settled' })).toBeVisible();
  await page.locator('.tab[href$="/texts"]').click();
  await expect(main.getByText('Ìtàn')).toHaveCount(1);
});

test('waits for days, in the browser and in the file, and does not ask twice', async ({ page }) => {
  await openDisagreeing(page);
  await page.keyboard.press('1');
  await expect(page.getByText('1 of 6 settled')).toBeVisible();
  await expect(page.getByText('Saved on this device')).toBeVisible();
  await page.reload();
  await expect(page.getByText('1 of 6 settled')).toBeVisible();

  // Every other place leads back to it.
  await page.locator('.tab[href$="/words"]').click();
  await expect(page.getByText('On 5 points two people have answered differently.')).toBeVisible();
  await page.getByRole('link', { name: 'Look at the differences' }).click();
  await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
  await page.keyboard.press('1');
  await expect(page.getByText('2 of 6 settled')).toBeVisible();
  await page.locator('.tab[href$="/words"]').click();
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByRole('menuitem', { name: 'Settle 4 differences' }).click();
  await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();

  // The same copy again brings nothing new.
  await mergeCopy(page, hers());
  await expect(page.getByText('“bisi.spellseed” is part of this project now.', { exact: true })).toBeVisible();
  await expect(page.getByText('2 of 6 settled')).toBeVisible();
});

test('shows what somebody else left open in the file they passed on', async ({ page }) => {
  await openProject(page, mergeProjects(mine(), hers(), undefined, { b: 'bisi.spellseed' }).project);
  await page.getByRole('link', { name: 'Look at the differences' }).click();
  await expect(page.getByText('0 of 6 settled')).toBeVisible();
  await expect(page.getByRole('main')).toContainText('Two copies of this project were brought together');
});

test('says so when there is nothing to settle', async ({ page }) => {
  await openProject(page, mine());
  await page.goto(page.url().replace(/\w+$/, 'differences'));
  await expect(page.getByRole('heading', { name: 'There are no differences' })).toBeVisible();
  await expect(page.getByRole('main').getByRole('button', { name: 'Merge a colleague’s copy' })).toBeVisible();
});
