import type { Page } from '@playwright/test';
import { createProject, defaultLanguage, newSource } from '@spellseed/core';
import { EXAMPLE, expect, expectNoSidewaysScroll, goToPlace, nextStop, openExample, openProject, test } from './support.ts';

const word = (page: Page) => page.getByRole('textbox', { name: 'One word' });
const form = (page: Page, number: number) => page.getByRole('textbox', { name: `Form ${number}` });
const cell = (page: Page, row: number, column: number) => page.locator(`[data-at="${row}/${column}"]`);
const words = (page: Page) => page.locator('.form-word .user-text');

/** Teaches a word the way a visitor does, with the keyboard alone from its first field on. */
async function teach(page: Page, base: string, forms: string[]): Promise<void> {
  await word(page).fill(base);
  await form(page, 1).focus();
  for (const each of forms) {
    await page.keyboard.type(each);
    await page.keyboard.press('Enter');
  }
  // Enter in the empty field that is left goes ahead.
  await page.keyboard.press('Enter');
  await expect(page.getByRole('grid')).toBeVisible();
}

async function openEndings(page: Page): Promise<void> {
  await openExample(page);
  await goToPlace(page, 'endings');
}

test('shows what each form adds and takes off while it is typed', async ({ page }) => {
  await openEndings(page);
  await word(page).fill('tala');
  await form(page, 1).fill('talano');
  await expect(page.locator('.teach-made mark')).toHaveText('no');
  await form(page, 2).fill('talori');
  await expect(page.locator('.teach-made').nth(1).locator('del')).toHaveText('a');
  await expect(page.locator('.teach-made').nth(1).locator('mark')).toHaveText('ori');
  await form(page, 3).fill('went');
  await expect(page.locator('.teach-made').nth(2)).toContainText('Kept as a word of its own.');
  await form(page, 4).fill('two words');
  await page.getByRole('button', { name: 'Find words that behave alike' }).click();
  await expect(form(page, 4)).toBeFocused();
  await expect(form(page, 4)).toHaveAttribute('aria-invalid', 'true');
  // Forms from the texts are a tap away.
  await form(page, 4).fill('');
  await page.getByRole('button', { name: 'talaka', exact: true }).click();
  await expect(form(page, 4)).toHaveValue('talaka');
  await page.getByRole('button', { name: 'talaka', exact: true }).click();
  await expect(form(page, 4)).toHaveValue('');
});

test('checks words in a grid, without a mouse', async ({ page, browserName }) => {
  await openEndings(page);
  await teach(page, 'tala', ['talano', 'talaka', 'talan']);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('tala');
  await expect(page.getByText('Only this word takes these forms so far.')).toBeVisible();
  const first = await words(page).allTextContents();
  expect(first).toHaveLength(8);

  await cell(page, 0, 0).focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowDown');
  await expect(cell(page, 1, 2)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(cell(page, 1, 2)).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.press('End');
  await expect(cell(page, 1, 3)).toBeFocused();
  await page.keyboard.press('Home');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Space');
  await expect(cell(page, 2, 0)).toHaveAttribute('aria-pressed', 'false');
  await expect(cell(page, 2, 1)).toHaveAttribute('aria-pressed', 'false');
  // One stop for the Tab key, then the button.
  await page.keyboard.press(nextStop(browserName));
  await expect(page.getByRole('button', { name: 'Accept 7 words, leave out 1' })).toBeFocused();
  await page.keyboard.press('Enter');

  await expect(page.getByText('8 words checked. The next ones are here.')).toBeVisible();
  await expect(cell(page, 0, 0)).toBeFocused();
  for (const old of first) await expect(words(page).filter({ hasText: new RegExp(`^${old}$`) })).toHaveCount(0);
  await expect(page.getByText('8 words take these forms.')).toBeVisible();

  await page.locator('.alike').getByRole('button', { name: 'Undo' }).click();
  await expect(words(page)).toHaveText(first);
  await expect(cell(page, 1, 2)).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByText('Only this word takes these forms so far.')).toBeVisible();
});

test('the button beside checked words takes back that step and no other', async ({ page }) => {
  await openEndings(page);
  await teach(page, 'tala', ['talano', 'talaka', 'talan']);
  await page.getByRole('button', { name: 'Accept 8 words' }).click();
  const isUsed = page.getByRole('checkbox', { name: 'Use it in the dictionary' });
  await isUsed.uncheck();
  await page.locator('.alike').getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByText('Other steps came after this one.')).toBeVisible();
  await expect(isUsed).not.toBeChecked();
  await page.keyboard.press('ControlOrMeta+z');
  await expect(isUsed).toBeChecked();
  await page.locator('.alike').getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByText('Only this word takes these forms so far.')).toBeVisible();
});

test('words that an ending explains are not asked about any more', async ({ page }) => {
  await openExample(page);
  const open = async () => Number((await page.locator('.words-effect').textContent())!.match(/(\d+) words to go/)![1]);
  const before = await open();
  await goToPlace(page, 'endings');
  await teach(page, 'tala', ['talano', 'talaka', 'talan', 'talashi']);
  await page.getByRole('button', { name: 'Accept 8 words' }).click();
  await expect(page.getByText('8 words checked.')).toBeVisible();
  await goToPlace(page, 'words');
  await expect.poll(open).toBeLessThan(before);
  await page.getByRole('button', { name: 'All words' }).click();
  await page.getByLabel('Show').selectOption('ending');
  await expect(page.locator('.word-row-standing').first()).toHaveText('Known through an ending');
});

test('accepts the rest together only when what was checked speaks for it', async ({ page }) => {
  await openEndings(page);
  await teach(page, 'tala', ['talano', 'talaka', 'talan']);
  const rest = page.locator('.rest');
  await expect(rest).toContainText('You have looked at 1 of 12 words.');
  await expect(rest.getByRole('button')).toHaveCount(0);
  await page.getByRole('button', { name: 'Accept 8 words' }).click();
  await expect(rest).toContainText('You have looked at 9 of 12 words.');
  await page.getByRole('button', { name: 'Accept 8 words' }).click();
  await expect(rest).toContainText('You looked at 17 words, and 100% of them were right in all their forms.');
  await expect(rest).toContainText('Nobody will have looked at them');
  const accept = rest.getByRole('button', { name: /^Accept \d+ words without looking$/ });
  const count = (await accept.textContent())!.match(/\d+/)![0];
  await rest.getByRole('button', { name: 'See the list' }).click();
  await expect(page.getByRole('dialog').getByRole('listitem').first()).toBeVisible();
  await page.keyboard.press('Escape');
  await accept.click();
  await expect(page.getByText(`${count} words were accepted without looking.`)).toBeVisible();
  await expect(page.getByText(`${17 + Number(count)} words take these forms.`)).toBeVisible();
  await page.keyboard.press('ControlOrMeta+z');
  await expect(page.getByText(`Undone: accepting ${count} words without looking`)).toBeVisible();
  await expect(page.getByText('17 words take these forms.')).toBeVisible();
});

test('nothing is offered together after many were left out', async ({ page }) => {
  await openEndings(page);
  await teach(page, 'tala', ['talano', 'talaka', 'talan']);
  for (let turn = 0; turn < 2; turn++) {
    await cell(page, 0, 0).click();
    await cell(page, 1, 0).click();
    await page.getByRole('button', { name: 'Accept 6 words, leave out 2' }).click();
    await expect(cell(page, 0, 0)).toHaveAttribute('aria-pressed', 'true');
  }
  await expect(page.locator('.rest')).toContainText('You looked at 17 words, and 13 of them were right in all their forms. That is too few');
});

test('names, changes, switches off and deletes what was taught', async ({ page }) => {
  await openEndings(page);
  await teach(page, 'tala', ['talano']);
  await page.getByRole('button', { name: 'Accept 8 words' }).click();
  await expect(page.getByText('8 words checked.')).toBeVisible();
  await page.getByRole('button', { name: 'Change name or forms' }).click();
  await page.getByRole('textbox', { name: 'Name' }).fill('place');
  await form(page, 2).fill('talaka');
  await expect(page.getByRole('radio', { name: 'Only words you check from now on' })).toBeChecked();
  await page.getByRole('button', { name: 'Save the changes' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('place');

  // A word that was checked can have another answer.
  await page.getByText('8 words with an answer').click();
  await page.locator('.member').first().click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.locator('[data-at="0/2"]')).toHaveAttribute('aria-pressed', 'false');
  await dialog.locator('[data-at="0/2"]').click();
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog).toHaveCount(0);

  await page.getByRole('button', { name: 'All endings' }).click();
  const item = page.locator('.taught-item');
  await expect(item).toContainText('place');
  await item.getByRole('checkbox', { name: 'Use it in the dictionary' }).uncheck();
  await expect(item).toContainText('Switched off: its forms are not in the dictionary.');
  await item.getByRole('button', { name: 'place' }).click();
  await page.getByRole('button', { name: 'Delete' }).click();
  await expect(item).toHaveCount(0);
  await page.getByRole('status').getByRole('button', { name: 'Undo' }).click();
  await expect(item).toContainText('place');
});

test('asks about endings that the texts suggest, and applies none by itself', async ({ page }) => {
  await openEndings(page);
  await page.getByText('Endings that may be hidden in your texts').click();
  const questions = page.locator('.suggestion');
  await expect(questions).toHaveCount(5);
  await expect(questions.first()).toContainText(/\d+ pairs in your texts, for example:/);
  const ending = await questions.first().getByRole('heading').textContent();
  await questions.first().getByRole('button', { name: /^No/ }).click();
  await expect(questions.first().getByRole('heading')).not.toHaveText(ending!);
  await questions.first().getByRole('button', { name: /^Yes, teach it with/ }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Teach a word and its forms');
  await expect(word(page)).not.toHaveValue('');
  await expect(form(page, 1)).not.toHaveValue('');
  await expect(form(page, 2)).toBeFocused();
  // Coming back to the form as well.
  await page.goto('./#/');
  await expect(page.getByRole('button', { name: EXAMPLE })).toBeVisible();
  await page.goBack();
  await expect(form(page, 2)).toBeFocused();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.locator('.taught-item')).toHaveCount(0);
});

test('fits on a phone: forms go over several lines instead of off the side', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await openEndings(page);
  await teach(page, 'tala', ['talano', 'talaka', 'talan', 'talashi']);
  await expect(page.locator('.form-grid-frame')).toHaveAttribute('data-stacked', 'true');
  await expectNoSidewaysScroll(page);
  for (const button of await page.locator('.form-cell').all()) {
    const box = (await button.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(320);
    expect(box.height).toBeGreaterThanOrEqual(43.5);
  }
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(page.locator('.form-grid-frame')).not.toHaveAttribute('data-stacked', 'true');
});

test('a grid that is measured again leaves the page where it is', async ({ page }) => {
  await openEndings(page);
  // Each word is a block with its forms below it, and much higher than its line in the table.
  await teach(page, 'tala', ['talano', 'talaka', 'talan', 'talashi', 'talari', 'talamu', 'talapo']);
  await expect(page.locator('.form-grid-frame')).toHaveAttribute('data-stacked', 'true');
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
  const before = await page.evaluate(() => scrollY);
  await page.getByRole('checkbox', { name: 'Use it in the dictionary' }).uncheck();
  await expect(page.getByText('Switched off')).toBeVisible();
  expect(await page.evaluate(() => scrollY)).toBe(before);
});

test('arrow keys follow the direction of the writing', async ({ page }) => {
  const language = { ...defaultLanguage('ug'), name: 'ئۇيغۇرچە', englishName: 'Uyghur' };
  const stems = ['كىتاب', 'مەكتەپ', 'قەلەم', 'دەرەخ'];
  const text = stems.flatMap((stem) => [stem, `${stem}لار`]).join(' ');
  await openProject(page, { ...createProject(language, { title: 'ئۇيغۇرچە' }), sources: [newSource({ title: 'بىر', text }, language)] }, 'endings');
  await teach(page, 'كىتاب', ['كىتابلار', 'كىتابنىڭ']);
  await expect(page.locator('.taught-forms mark').first()).toHaveText('لار');
  await cell(page, 0, 0).focus();
  await page.keyboard.press('ArrowLeft');
  await expect(cell(page, 0, 1)).toBeFocused();
  const [stem, made] = [(await cell(page, 0, 0).boundingBox())!, (await cell(page, 0, 1).boundingBox())!];
  expect(made.x).toBeLessThan(stem.x);
  await page.keyboard.press('ArrowRight');
  await expect(cell(page, 0, 0)).toBeFocused();
});

test('says which words it cannot offer: those that are never in the texts by themselves', async ({ page }) => {
  const language = { ...defaultLanguage('ca'), name: 'Català', englishName: 'Catalan' };
  const text = "home d'home amic d'amic d'aigua d'or d'hivern";
  await openProject(page, { ...createProject(language, { title: 'Català' }), sources: [newSource({ title: 'Un', text }, language)] }, 'endings');
  await teach(page, 'home', ["d'home"]);
  await expect(words(page)).toHaveText(['amic']);
  await expect(page.getByText('1 word is left that is in your texts both by itself and with at least one of these forms.')).toBeVisible();
  await page.getByRole('button', { name: 'Accept 1 word' }).click();
  await expect(page.getByText('No other word is left that is in your texts both by itself and with one of these forms.')).toBeVisible();
});
