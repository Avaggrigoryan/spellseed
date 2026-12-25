import type { Page } from '@playwright/test';
import { expect, goToPlace } from './support.ts';

/**
 * Leads the open example through everything that "Words" and "Endings" can show, and calls `look` each time.
 * Finds its way by structure and not by texts, so that it works in any language of the interface.
 */
export async function everyState(page: Page, look: (state: string) => Promise<void>): Promise<void> {
  await words(page, look);
  await endings(page, look);
}

async function words(page: Page, look: (state: string) => Promise<void>): Promise<void> {
  const dialog = page.locator('dialog[open]');
  const actions = dialog.locator('.dialog-actions button');
  const open = async (word: string) => {
    await page.goto(`${page.url().replace(/\?.*/, '')}?word=${word}`);
    await expect(page.locator('.ask-word .word')).toHaveText(word);
  };
  await goToPlace(page, 'words');
  await open('doant');
  await page.locator('.ask-more .button-quiet').click();
  await page.locator('.ask-write input').fill('two words');
  await page.locator('.ask-write button[type=submit]').click();
  await expect(page.locator('.ask-write [aria-invalid=true]')).toBeVisible();
  await look('words, writing the right one');
  await page.locator('.ask-write .button-quiet').click();

  await open('with');
  await page.locator('.ask-answers button').nth(1).click();
  await expect(page.locator('.ask-similar')).toBeVisible();
  await look('words, similar ones offered');
  await page.locator('.ask-similar button').first().click();
  await expect(dialog.locator('.similar-list')).toBeVisible();
  await look('words, similar ones');
  await actions.last().click();

  await page.locator('.ask-answers button').nth(2).click();
  await page.locator('.words-effect button').click();
  await expect(page.locator('.words-effect button')).toHaveCount(1);
  await look('words, put off');

  await page.locator('.seen-twice .button-quiet').click();
  await expect(dialog.locator('.seen-twice-list li').first()).toBeVisible();
  await look('words, those seen twice');
  await page.keyboard.press('Escape');

  await page.locator('.your-name button').click();
  await dialog.locator('input').fill('Adé');
  await look('words, a name');
  await actions.first().click();

  await page.locator('.ways button').last().click();
  await page.locator('.word-row-select input').nth(1).check();
  await look('words, the list with one selected');
  await page.locator('.word-row-word').first().click();
  await expect(dialog.locator('.ask-word')).toBeVisible();
  await look('words, one from the list');
  await page.keyboard.press('Escape');
  await page.locator('.word-list-count button').last().click();
  await dialog.locator('textarea').fill('hevi bakoto ile');
  await look('words, adding some');
  await actions.last().click();

  await page.locator('.word-list-tools select').first().selectOption('open');
  await page.locator('.word-list-count button').first().click();
  await page.locator('.word-list-change button').first().click();
  await page.locator('.ways button').first().click();
  await expect(page.locator('.finished')).toBeVisible();
  await look('words, finished');
  // Back to where there is something to ask.
  await page.keyboard.press('ControlOrMeta+z');
}

async function endings(page: Page, look: (state: string) => Promise<void>): Promise<void> {
  const fields = page.locator('.teach-forms input');
  await goToPlace(page, 'endings');
  await page.locator('.teach-base input').fill('tala');
  for (const [index, form] of ['talano', 'talori', 'went', 'two words'].entries()) await fields.nth(index).fill(form);
  await page.locator('.teach button[type=submit]').click();
  await expect(page.locator('.teach [aria-invalid=true]')).toBeVisible();
  await look('endings, teaching');
  await fields.nth(3).fill('talaka');
  await fields.nth(1).fill('talan');
  await fields.nth(2).fill('talashi');
  await page.locator('.teach button[type=submit]').click();

  const accept = page.locator('.alike .button-primary');
  const answers = page.locator('.drawer summary');
  await page.locator('[data-at="0/0"]').click();
  await page.locator('[data-at="1/1"]').click();
  await look('endings, checking words');
  await page.locator('[data-at="0/0"]').click();
  await page.locator('[data-at="1/1"]').click();
  for (const looked of [8, 16]) {
    // Under load the next eight words come in two parts.
    await expect(page.locator('[data-at="7/0"]')).toBeVisible();
    await accept.click();
    await expect(answers).toContainText(String(looked));
  }
  await answers.click();
  await expect(page.locator('.rest button')).toHaveCount(2);
  await look('endings, the rest at once');
  await page.locator('.rest button').last().click();
  await expect(page.locator('dialog[open] li').first()).toBeVisible();
  await look('endings, the list of the rest');
  await page.keyboard.press('Escape');
  await page.locator('.member').first().click();
  await expect(page.locator('dialog[open] .form-cell').first()).toBeVisible();
  await look('endings, one word again');
  await page.keyboard.press('Escape');

  await page.locator('.ending-page > .row button').first().click();
  await fields.nth(4).fill('talami');
  await expect(page.locator('.teach input[type=radio]')).toHaveCount(2);
  await look('endings, changing the forms');
  await page.locator('.teach button[type=submit]').click();
  await page.locator('.ending-page > .button-quiet').click();
  await answers.click();
  await expect(page.locator('.suggestion').first()).toBeVisible();
  await look('endings, taught ones and suggestions');
}
