import { createProject, defaultLanguage, newSource, packProject, type Decision } from '@spellseed/core';
import type { Page } from '@playwright/test';
import { expect, reloadWhenSaved, test } from './support.ts';

/** A project file with one Yoruba sentence of 13 words, and the words somebody has said yes to. */
function projectFile(yes: string[]) {
  const language = defaultLanguage('yo');
  const project = createProject(language, { title: 'Ìwé' });
  const text = 'Gbogbo ènìyàn ni a bí ní òmìnira; iyì àti ẹ̀tọ́ kọ̀ọ̀kan sì dọ́gba.';
  project.sources = [newSource({ title: 'Àpilẹ̀kọ kìíní', text }, language)];
  project.decisions = new Map(yes.map((word): [string, Decision] => [word, { word, verdict: 'yes' }]));
  return { mimeType: 'application/zip', buffer: Buffer.from(packProject(project)) };
}

async function fromMenu(page: Page, item: string, name: string, yes: string[]) {
  await page.getByRole('button', { name: 'Menu' }).click();
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('menuitem', { name: item }).click()]);
  await chooser.setFiles({ name, ...projectFile(yes) });
}

test('shows, keeps and takes back what a colleague decided', async ({ page }) => {
  await page.goto('./');
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'Open a saved project' }).click()]);
  await chooser.setFiles({ name: 'mine.spellseed', ...projectFile([]) });
  await expect(page.locator('.workspace-title')).toHaveText('Ìwé');
  const count = page.locator('.page-sheet-count');
  await expect(count).toHaveText('13 of 13 words still underlined');

  await fromMenu(page, 'Merge a colleague’s copy', 'hers.spellseed', ['gbogbo', 'ẹ̀tọ́']);
  await expect(count).toHaveText('11 of 13 words still underlined');
  await expect(page.locator('.page-sheet .squiggle[data-known]')).toHaveText(['Gbogbo', 'ẹ̀tọ́']);
  await fromMenu(page, 'Merge a colleague’s copy', 'his.spellseed', ['iyì']);
  await expect(count).toHaveText('10 of 13 words still underlined');
  await reloadWhenSaved(page);
  await expect(count).toHaveText('10 of 13 words still underlined');

  await fromMenu(page, 'Merge a colleague’s copy', 'theirs.spellseed', ['sì', 'àti']);
  await expect(count).toHaveText('8 of 13 words still underlined');
  await page.getByRole('main').focus();
  await page.keyboard.press('ControlOrMeta+z');
  await expect(count).toHaveText('10 of 13 words still underlined');
  await reloadWhenSaved(page);
  await expect(count).toHaveText('10 of 13 words still underlined');
});

test('refuses to merge another language', async ({ page }) => {
  await page.goto('./#/new');
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('combobox').fill('wolof');
  await dialog.getByRole('option').first().click();
  await dialog.getByRole('button', { name: 'Create the project' }).click();
  await expect(page.locator('.workspace-title')).toContainText('Wolof');
  await fromMenu(page, 'Merge a colleague’s copy', 'yoruba.spellseed', []);
  await expect(page.getByText(/“yoruba\.spellseed” is a project for .*Yorùbá.*, so it cannot be merged/)).toBeVisible();
  await expect(page.locator('.workspace-title')).toContainText('Wolof');
});
