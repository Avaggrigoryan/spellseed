import type { Page } from '@playwright/test';
import { createProject, defaultLanguage, newSource } from '@spellseed/core';
import { expect, goToPlace, isComplete, openExample, openProject, test } from './support.ts';

/** In the page: what it has asked its worker for, and what it has changed on the screen. */
declare const inPage: { steps: string[] };

// A place that goes on working when nobody does anything looks right. But it slows down everything else, and empties the battery.
test.beforeEach(({ page }) =>
  page.addInitScript(() => {
    const steps: string[] = [];
    Object.assign(window, { inPage: { steps } });
    const { postMessage } = Worker.prototype;
    Worker.prototype.postMessage = function (this: Worker, message: { type?: string; name?: string }, ...rest: unknown[]) {
      steps.push(`asks for ${message.name ?? message.type}`);
      (postMessage as (...args: unknown[]) => void).call(this, message, ...rest);
    };
    new MutationObserver((changes) => {
      for (const { target } of changes) steps.push(`changes ${(target instanceof Element ? target : target.parentElement)?.className || target.nodeName}`);
    }).observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
  }),
);

/** Within a few seconds there comes half a second in which nothing happens any more. */
async function expectRest(page: Page, where: string): Promise<void> {
  await isComplete(page);
  const steps = async () => {
    await page.evaluate(() => void (inPage.steps.length = 0));
    await page.waitForTimeout(500);
    return page.evaluate(() => [...new Set(inPage.steps)]);
  };
  await expect.poll(steps, where).toEqual([]);
}

test('every place comes to rest', async ({ page }) => {
  await openExample(page);
  for (const place of ['texts', 'letters', 'words', 'endings', 'try', 'home']) {
    await goToPlace(page, place);
    await expectRest(page, place);
  }
});

test('comes to rest when no word is left to look at', async ({ page }) => {
  const language = { ...defaultLanguage('ca'), name: 'Català', englishName: 'Catalan' };
  const source = newSource({ title: 'Un', text: "home d'home amic d'amic" }, language);
  await openProject(page, { ...createProject(language, { title: 'Català' }), sources: [source] }, 'endings');
  await page.getByRole('textbox', { name: 'One word' }).fill('home');
  await page.getByRole('textbox', { name: 'Form 1' }).fill("d'home");
  await page.getByRole('button', { name: 'Find words that behave alike' }).click();
  await expect(page.getByRole('grid')).toBeVisible();
  await page.getByRole('button', { name: 'Show others' }).click();
  await expect(page.getByText('You passed by 1 word without an answer.')).toBeVisible();
  await expectRest(page, 'passed by');
  await page.getByRole('button', { name: 'Show it again' }).click();
  await page.getByRole('button', { name: 'Accept 1 word' }).click();
  await expect(page.getByText('No other word is left')).toBeVisible();
  await expectRest(page, 'accepted');
});
