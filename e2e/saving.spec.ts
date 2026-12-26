import { createProject, defaultLanguage, newSource, packProject, type Decision, type Project } from '@spellseed/core';
import type { Page } from '@playwright/test';
import { expect, goToPlace, holdable, openProject, reloadWhenSaved, test, whileBusy } from './support.ts';

/** A project with one Yoruba sentence of 13 words, and the words somebody has said yes to. */
function projectWith(yes: string[], title = 'Ìwé'): Project {
  const language = defaultLanguage('yo');
  const project = createProject(language, { title });
  const text = 'Gbogbo ènìyàn ni a bí ní òmìnira; iyì àti ẹ̀tọ́ kọ̀ọ̀kan sì dọ́gba.';
  project.sources = [newSource({ title: 'Àpilẹ̀kọ kìíní', text }, language)];
  project.decisions = new Map(yes.map((word): [string, Decision] => [word, { word, verdict: 'yes' }]));
  return project;
}

const projectFile = (yes: string[]) => ({ mimeType: 'application/zip', buffer: Buffer.from(packProject(projectWith(yes))) });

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

test('what was asked for one project does not get into another one that is opened meanwhile', async ({ page }) => {
  await holdable(page);
  await openProject(page, projectWith([], 'Ìwé kejì'), 'texts');
  const other = page.url();
  const own = projectWith(['ènìyàn']);
  // A text that stays out of the file. Because of it, the worker has to count again when another one is removed.
  own.sources.push({ ...newSource({ title: 'Lẹ́tà', text: 'Gbogbo ènìyàn' }, own.language), shareText: false });
  await openProject(page, own, 'texts');
  const mine = page.url();
  const title = page.locator('.workspace-title');

  const goElsewhere = async () => {
    await page.goto(other);
    await expect(title).toHaveText('Ìwé kejì');
  };
  const expectUntouched = async (what: string) => {
    await test.step(what, async () => {
      await expect(page.locator('.page-sheet-count')).toHaveText('13 of 13 words still underlined');
      await expect(page.locator('.text-row')).toHaveCount(1);
      await page.getByRole('button', { name: 'Menu' }).click();
      await expect(page.getByRole('menuitem', { name: 'Undo' })).toBeDisabled();
      await page.keyboard.press('Escape');
      await page.goto(mine);
      await expect(title).toHaveText('Ìwé');
    });
  };

  await whileBusy(page, () => fromMenu(page, 'Merge a colleague’s copy', 'hers.spellseed', ['gbogbo', 'ẹ̀tọ́']), goElsewhere);
  await expectUntouched('a merge');

  await whileBusy(page, () => page.getByRole('button', { name: 'Remove “Àpilẹ̀kọ kìíní”' }).click(), goElsewhere);
  await expectUntouched('the removal of a text that both have');
  await expect(page.locator('.text-row')).toHaveCount(2);

  await page.getByRole('button', { name: 'Paste text' }).click();
  await page.getByRole('dialog').getByLabel('The text').fill('Ilé wa dára.');
  await whileBusy(page, () => page.getByRole('dialog').getByRole('button', { name: 'Add this text' }).click(), goElsewhere);
  await expectUntouched('a text');
  // It is where it was pasted. Whoever leaves does not lose it.
  await expect(page.locator('.text-row')).toHaveCount(3);

  await goToPlace(page, 'words');
  await page.getByRole('button', { name: 'All words' }).click();
  await page.getByRole('button', { name: 'Select all 16' }).click();
  await whileBusy(page, () => page.getByRole('button', { name: 'Accept 16 words' }).click(), goElsewhere);
  await expectUntouched('words from the list');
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
