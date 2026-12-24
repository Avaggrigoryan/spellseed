import { expect, openExample, test } from './support.ts';

test('makes a project without a mouse', async ({ page }) => {
  await page.goto('./');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Skip to the content' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('main')).toBeFocused();
  expect(page.url()).not.toContain('#main');

  const start = page.getByRole('link', { name: 'Start with my language' });
  while (!(await start.evaluate((element) => element === document.activeElement))) await page.keyboard.press('Tab');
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
  await page.keyboard.press('Control+A');
  await page.keyboard.type('wolof');
  await expect(options.first()).toContainText('wo');
  await page.keyboard.press('Enter');
  await expect(search).toHaveValue('Wolof');
  // Enter in a field goes ahead.
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Texts');
  await expect(page.getByRole('main')).toBeFocused();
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
  await page.keyboard.press('Control+z');
  await expect(page.getByText('Undone: merging “copy.spellseed”')).toBeVisible();
  await page.keyboard.press('Control+Shift+z');
  await expect(page.getByText('Done again: merging “copy.spellseed”')).toBeVisible();
  await page.keyboard.press('Control+z');
  await page.keyboard.press('Control+z');
  await expect(page.getByText('Nothing to undo')).toBeVisible();
});
