import type { Page } from '@playwright/test';
import { createProject, defaultLanguage, newSource } from '@spellseed/core';
import { expect, makeProject, openProject, test } from './support.ts';

// On a Mac, every window on the computer has the same clipboard.
test.describe.configure({ mode: 'default' });

/** As if it came from another program, with the line ends of that program. */
async function copy(page: Page, text: string): Promise<void> {
  await page.evaluate((text) => {
    const onCopy = (event: ClipboardEvent) => {
      event.preventDefault();
      event.clipboardData!.setData('text/plain', text);
    };
    document.addEventListener('copy', onCopy, { once: true });
  }, text);
  await page.keyboard.press('ControlOrMeta+c');
}

test('pasted text is looked through at once', async ({ page }) => {
  const language = defaultLanguage('yo');
  const project = { ...createProject(language, { title: 'Ìwé' }), sources: [newSource({ title: 'Ilé', text: 'Ilé wa dára.' }, language)] };
  project.decisions = new Map(['ilé', 'wa'].map((word) => [word, { word, verdict: 'yes' }]));
  await openProject(page, project, 'try');
  await copy(page, 'Ilé wa.\r\nỌmọo');
  const box = page.getByRole('textbox', { name: /^Your text in/ });
  await box.click();
  await page.evaluate(() => {
    const words = document.querySelector('.try-copy')!;
    const observer = new MutationObserver(() => {
      if (!words.querySelector('.is-held')) return;
      observer.disconnect();
      words.classList.add('has-waited');
    });
    observer.observe(words, { subtree: true, childList: true, attributes: true });
  });
  await page.keyboard.press('ControlOrMeta+v');
  await expect(box).toHaveValue('Ilé wa.\nỌmọo');
  // Nobody is going to finish the last word: it was finished when it was copied. So it does not wait for that.
  await expect(page.locator('.try-copy .squiggle:not(.is-held):not([data-known])')).toHaveText(['Ọmọo']);
  await expect(page.locator('.try-copy')).not.toHaveClass(/has-waited/);
});

test('cells of a spreadsheet are pasted as text, although a picture of them comes along', async ({ page }) => {
  await makeProject(page, 'yor', 'Yorùbá');
  const paste = (text: string) =>
    page.evaluate((text) => {
      const clipboardData = new DataTransfer();
      if (text) clipboardData.setData('text/plain', text);
      clipboardData.items.add(new File(['PNG'], 'image.png', { type: 'image/png' }));
      document.body.dispatchEvent(Object.assign(new Event('paste', { bubbles: true, cancelable: true }), { clipboardData }));
    }, text);
  await paste('Ilé\tọjà');
  await expect(page.getByRole('dialog').getByLabel('The text')).toHaveValue('Ilé\tọjà');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  // A picture alone is a file like any other, and whoever pastes it hears why it is of no use.
  await paste('');
  await expect(page.getByText('image.png')).toBeVisible();
});

test('a new text can be pasted anywhere on the page', async ({ page }) => {
  await makeProject(page, 'yor', 'Yorùbá');
  await copy(page, 'Gbogbo ènìyàn ni a bí ní òmìnira.');
  await page.keyboard.press('ControlOrMeta+v');
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByLabel('The text')).toHaveValue('Gbogbo ènìyàn ni a bí ní òmìnira.');
  // In a field, it goes there and nowhere else.
  await dialog.getByLabel('Title').click();
  await page.keyboard.press('ControlOrMeta+v');
  await expect(dialog.getByLabel('Title')).toHaveValue('Gbogbo ènìyàn ni a bí ní òmìnira.');
  await expect(dialog.getByLabel('The text')).toHaveValue('Gbogbo ènìyàn ni a bí ní òmìnira.');
  await dialog.getByRole('button', { name: 'Add this text' }).click();
  await expect(page.locator('.text-row')).toHaveCount(1);
});
