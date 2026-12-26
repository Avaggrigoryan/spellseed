import type { Locator, Page } from '@playwright/test';
import { createProject, defaultLanguage, newSource } from '@spellseed/core';
import { expect, goToPlace, makeProject, nextStop, openExample, openProject, reloadWhenSaved, test } from './support.ts';

test('makes a project without a mouse', async ({ page, browserName }) => {
  await page.goto('./');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.keyboard.press(nextStop(browserName));
  await expect(page.getByRole('link', { name: 'Skip to the content' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('main')).toBeFocused();
  expect(page.url()).not.toContain('#main');

  const start = page.getByRole('link', { name: 'Start with my language' });
  while (!(await start.evaluate((element) => element === document.activeElement))) await page.keyboard.press(nextStop(browserName));
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog');
  const search = dialog.getByRole('combobox', { name: 'Which language?' });
  await expect(search).toBeFocused();
  await page.keyboard.type('quech');
  const options = dialog.getByRole('option');
  await expect(options.first()).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('ArrowDown');
  await expect(options.nth(1)).toHaveAttribute('aria-selected', 'true');
  await expect(search).toHaveAttribute('aria-activedescendant', (await options.nth(1).getAttribute('id'))!);
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowUp');
  await expect(options.last()).toHaveAttribute('aria-selected', 'true');
  // Escape closes the list and leaves the dialog alone.
  await page.keyboard.press('Escape');
  await expect(options).toHaveCount(0);
  await expect(dialog).toBeVisible();
  await page.keyboard.press('ArrowDown');
  await expect(options.first()).toBeVisible();
  await page.keyboard.press('Home');
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.type('wolof');
  await expect(options.first()).toContainText('wo');
  await page.keyboard.press('Enter');
  await expect(search).toHaveValue('Wolof');
  // Enter in a field goes ahead.
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Texts');
  await expect(page.getByRole('main')).toBeFocused();
});

test('no browser corrects words that it does not know', async ({ page }) => {
  await openExample(page);
  const fields = page.locator('.input-user, .try-box');
  for (const place of ['endings', 'try']) {
    await goToPlace(page, place);
    await expect(fields.first()).toBeVisible();
    const found = await fields.evaluateAll((elements) =>
      (elements as (HTMLInputElement & { autocorrect?: boolean })[]).map((element) => ({
        corrects: element.getAttribute('autocorrect'),
        // Some browsers have this, and go by it.
        correctsToo: element.autocorrect ?? false,
        capitals: element.getAttribute('autocapitalize'),
        underlines: element.spellcheck,
      })),
    );
    for (const field of found) expect(field, place).toEqual({ corrects: 'off', correctsToo: false, capitals: 'none', underlines: false });
  }
});

test('no browser lays the words of other days over the page', async ({ page }) => {
  const field = page.locator('.ask-write input');
  const write = async (word: string) => {
    await page.locator('.ask-more .button-quiet').click();
    await field.fill('');
    await field.pressSequentially(word);
  };
  await openExample(page);
  // Firefox knows a field by its id, and that is the same one whenever somebody begins like this.
  for (const word of ['donat', 'dorim']) {
    await write(word);
    await page.keyboard.press('Enter');
    await expect(field).toHaveCount(0);
    await reloadWhenSaved(page);
  }
  await write('do');
  // By then a list would be there, and these keys would choose from it.
  await page.waitForTimeout(500);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Tab');
  await expect(field).toHaveValue('do');
});

test('the list of languages waits while somebody looks something up in another window', async ({ page }) => {
  await page.goto('./#/new');
  const search = page.getByRole('combobox', { name: 'Which language?' });
  const options = page.getByRole('dialog').getByRole('option');
  await search.fill('quech');
  await expect(options.first()).toBeVisible();
  // The browser tells the field, which stays the active one of its page.
  await search.evaluate((element) => element.dispatchEvent(new FocusEvent('blur')));
  await expect(options.first()).toBeVisible();
  await page.getByRole('dialog').getByRole('heading').click();
  await expect(options).toHaveCount(0);
});

test('a language can be tapped where a tap takes the focus from the field first, as on an iPhone', async ({ page }) => {
  await page.goto('./#/new');
  const dialog = page.getByRole('dialog');
  const search = dialog.getByRole('combobox', { name: 'Which language?' });
  const options = dialog.getByRole('listbox', { name: 'Which language?' }).getByRole('option');
  await search.fill('armen');
  await expect(options.first()).toContainText('Armenian');
  // The keyboard is put away.
  await search.evaluate((element) => element.blur());
  await expect(search).not.toBeFocused();
  await expect(options.first()).toBeVisible();
  await dialog.getByRole('heading').click();
  await expect(options).toHaveCount(0);
  await search.click();
  await expect(options.first()).toContainText('Armenian');
  await page.evaluate(() => document.addEventListener('pointerup', () => (document.activeElement as HTMLElement).blur(), true));
  await options.first().click();
  await expect(options).toHaveCount(0);
  await expect(dialog.getByLabel('What do its speakers call it?')).toHaveValue('հայերեն');
  // Nothing is left to choose, so the list stays away from the fields below.
  await search.click();
  await expect(options).toHaveCount(0);
});

test('gives the focus back when a dialog closes', async ({ page }) => {
  await page.goto('./');
  const start = page.getByRole('link', { name: 'Start with my language' });
  await start.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(start).toBeFocused();
  // Back goes where it was before the dialog, not into it again.
  await expect(page).toHaveURL(/#\/$/);
});

test('the menu works like a menu', async ({ page }) => {
  await openExample(page);
  const trigger = page.getByRole('button', { name: 'Menu' });
  await trigger.focus();
  await page.keyboard.press('Enter');
  const items = page.getByRole('menuitem');
  // Undo and redo have nothing to do yet and are passed over.
  await expect(items.filter({ hasText: 'Save as a file' })).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await expect(items.last()).toBeFocused();
  await page.keyboard.press('Home');
  await expect(items.filter({ hasText: 'Save as a file' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(items).toHaveCount(0);
  await expect(trigger).toBeFocused();
});

test('undoes and redoes with the usual keys', async ({ page }, info) => {
  await openExample(page);
  // A copy in which nothing was decided differently still counts as a step that can be taken back.
  await page.getByRole('button', { name: 'Menu' }).click();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: 'Save as a file' }).click()]);
  const file = info.outputPath('copy.spellseed');
  await download.saveAs(file);
  await page.getByRole('button', { name: 'Menu' }).click();
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('menuitem', { name: 'Merge a colleague’s copy' }).click()]);
  await chooser.setFiles(file);
  await expect(page.getByText('is part of this project now.')).toBeVisible();
  await page.getByRole('main').focus();
  await page.keyboard.press('ControlOrMeta+z');
  await expect(page.getByText('Undone: merging “copy.spellseed”')).toBeVisible();
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await expect(page.getByText('Done again: merging “copy.spellseed”')).toBeVisible();
  await page.keyboard.press('ControlOrMeta+z');
  await page.keyboard.press('ControlOrMeta+z');
  await expect(page.getByText('Nothing to undo')).toBeVisible();
});

/** Presses Enter on it as somebody without a mouse does. Afterwards the keyboard has to be somewhere, and not at the top. */
async function enter(page: Page, button: Locator, isDone: () => Promise<void>): Promise<void> {
  await button.focus();
  await page.keyboard.press('Enter');
  await isDone();
  await expect.poll(() => page.evaluate(() => document.activeElement?.localName ?? 'body')).not.toBe('body');
  // And it stays there.
  await page.waitForTimeout(400);
  expect(await page.evaluate(() => document.activeElement?.localName ?? 'body')).not.toBe('body');
}

test.describe('the focus is not lost with the button that was pressed', () => {
  test('among the texts', async ({ page }) => {
    await makeProject(page, 'yor', 'Yorùbá');
    const rows = page.locator('.text-row');
    for (const [count, text] of ['Ǝni kan ní ilé.', 'Ọmọ náà wá sí ilé.'].entries()) {
      await page.getByRole('button', { name: 'Paste text' }).first().click();
      await page.getByRole('dialog').getByLabel('The text').fill(text);
      await enter(page, page.getByRole('button', { name: 'Add this text' }), () => expect(rows).toHaveCount(count + 1));
    }
    await enter(page, page.getByRole('button', { name: /^Remove “/ }).last(), () => expect(rows).toHaveCount(1));
    await enter(page, page.locator('.toast').getByRole('button', { name: 'Undo' }), () => expect(rows).toHaveCount(2));
    const reminder = page.locator('.notice').filter({ hasText: 'Your work is saved in this browser.' });
    await enter(page, reminder.getByRole('button').last(), () => expect(reminder).toHaveCount(0));
  });

  test('among the letters', async ({ page }) => {
    await makeProject(page, 'yor', 'Yorùbá');
    await page.getByRole('button', { name: 'Paste text' }).first().click();
    await page.getByRole('dialog').getByLabel('The text').fill('Ǝni kan ní ilé.');
    await page.getByRole('button', { name: 'Add this text' }).click();
    await goToPlace(page, 'letters');
    const setting = page.locator('.letter-setting').filter({ has: page.getByRole('heading', { name: 'Read one thing as another', exact: true }) });
    const fields = setting.getByRole('textbox');
    await fields.nth(0).fill('Ǝ');
    await fields.nth(1).fill('Ẹ');
    await fields.nth(1).press('Enter');
    const change = setting.getByRole('button', { name: 'Change 1 place' });
    await enter(page, change, () => expect(change).toHaveCount(0));
  });

  test('among the words', async ({ page }) => {
    const language = defaultLanguage('yo');
    const project = { ...createProject(language, { title: 'Ìwé' }), sources: [newSource({ title: 'Ìtàn', text: 'ilé ọmọ' }, language)] };
    await openProject(page, { ...project, decisions: new Map([['ọmọ', { word: 'ọmọ', verdict: 'yes' as const }]]) });
    await page.locator('.ask-answers').getByRole('button', { name: 'Later' }).click();
    const look = page.getByRole('button', { name: 'Look at it now' }).first();
    await enter(page, look, () => expect(page.locator('.ask-word .word')).toHaveText('ilé'));
    await page.getByRole('button', { name: 'All words' }).click();
    await enter(page, page.getByRole('button', { name: /^Select all/ }), () => expect(page.locator('.word-list-change')).toBeVisible());
    await enter(page, page.getByRole('button', { name: 'Accept 2 words' }), () => expect(page.locator('.word-list-change')).toHaveCount(0));
  });
});
