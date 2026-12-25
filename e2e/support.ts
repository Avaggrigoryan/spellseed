import { test as base, expect, type Page } from '@playwright/test';
import { packProject, type Project } from '@spellseed/core';

/** Every test fails when the page reports an error: an exception, a refused resource, a broken rule of the content policy. */
export const test = base.extend<{ problems: string[] }>({
  problems: [
    async ({ page }, use) => {
      const problems: string[] = [];
      page.on('pageerror', (error) => problems.push(`${error.name}: ${error.message}`));
      page.on('console', (message) => {
        if (message.type() === 'error') problems.push(message.text());
      });
      await use(problems);
      expect(problems).toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };

export const EXAMPLE = 'Try it with an invented language';

/** Opens the ready example project and waits until its page of text is there. */
export async function openExample(page: Page): Promise<void> {
  await page.goto('./');
  await page.getByRole('button', { name: EXAMPLE }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Words' })).toBeVisible();
  await expect(page.getByRole('complementary', { name: 'The page' }).locator('.squiggle').first()).toBeAttached();
}

/** Opens a project from a file, as somebody does who got one, and goes to one of its places. */
export async function openProject(page: Page, project: Project, place = 'words'): Promise<void> {
  await page.goto('./');
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Open a saved project' }).click();
  await (await chooser).setFiles({ name: 'project.spellseed', mimeType: 'application/zip', buffer: Buffer.from(packProject(project)) });
  await page.waitForURL(/#\/project\//);
  await goToPlace(page, place);
}

export async function goToPlace(page: Page, place: string): Promise<void> {
  const tab = page.locator(`.tab[href$="/${place}"]`);
  await tab.click();
  await expect(tab).toHaveAttribute('aria-current', 'page');
}

/** Makes a project the way a visitor does and ends up at its texts. */
export async function makeProject(page: Page, search: string, ownName?: string): Promise<void> {
  await page.goto('./#/new');
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('combobox', { name: 'Which language?' }).fill(search);
  await dialog.getByRole('option').first().click();
  if (ownName) await dialog.getByLabel('What do its speakers call it?').fill(ownName);
  await dialog.getByRole('button', { name: /^Create/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Texts' })).toBeVisible();
}

/** Chooses a language in the menu that is visible at this width. */
export async function switchLanguage(page: Page, tag: string): Promise<void> {
  await page.locator('.language-menu select').filter({ visible: true }).selectOption(tag);
  await expect(page.locator('html')).toHaveAttribute('lang', tag);
}

/** Nothing sticks out at the side. */
export async function expectNoSidewaysScroll(page: Page): Promise<void> {
  const { scroll, client } = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    client: document.documentElement.clientWidth,
  }));
  expect(scroll).toBeLessThanOrEqual(client);
}
