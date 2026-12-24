import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, openExample, switchLanguage, test } from './support.ts';

/** axe brings its own, newer copy of Playwright's types. */
type AxePage = ConstructorParameters<typeof AxeBuilder>[0]['page'];

async function check(page: Page, where: string): Promise<void> {
  const { violations } = await new AxeBuilder({ page: page as unknown as AxePage }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']).analyze();
  const found = violations.map(({ id, nodes }) => `${where}: ${id} at ${nodes.map(({ target }) => target.join(' ')).join(', ')}`);
  expect(found).toEqual([]);
}

for (const colorScheme of ['light', 'dark'] as const) {
  test.describe(`${colorScheme} colours`, () => {
    test.use({ colorScheme });

    test('screens outside a project', async ({ page }) => {
      await page.goto('./');
      await check(page, 'front');
      await expect(page.locator('.sample-count')).toHaveText('No words underlined', { timeout: 8000 });
      await check(page, 'front, released');
      for (const name of ['kit', 'about', 'repair']) {
        await page.goto(`./#/${name}`);
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        await check(page, name);
      }
    });

    test('new project', async ({ page }) => {
      await page.goto('./#/new');
      const dialog = page.getByRole('dialog');
      await dialog.getByRole('combobox').fill('khmer');
      await expect(dialog.getByRole('option').first()).toBeVisible();
      await check(page, 'list open');
      await dialog.getByRole('option').first().click();
      await dialog.getByLabel('What do its speakers call it?').fill('');
      await dialog.getByRole('button', { name: 'Create it anyway' }).click();
      await check(page, 'with a warning and an error');
    });

    test('every place of a project', async ({ page }) => {
      await openExample(page);
      for (const place of ['texts', 'letters', 'words', 'endings', 'try', 'home']) {
        await page.goto(page.url().replace(/\w+$/, place));
        await expect(page.locator(`.tab[aria-current][href$="/${place}"]`)).toBeVisible();
        await check(page, place);
      }
      await page.getByRole('button', { name: 'Menu' }).click();
      await check(page, 'menu open');
      await page.keyboard.press('Escape');
      await switchLanguage(page, 'ar');
      await check(page, 'in Arabic');
    });
  });
}

test('things to press are large enough for a finger', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const small = () =>
    page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('button, a, select, input, [role=option]')]
        // Links inside a sentence are as high as the line. WCAG leaves them out.
        .filter((element) => element.checkVisibility({ opacityProperty: false }) && !element.closest('p, li .reading, h3') && !element.matches('.skip-link'))
        .map((element) => ({ element, box: (element.closest('.choice') ?? element).getBoundingClientRect() }))
        .filter(({ box }) => box.height < 43.5 || box.width < 43.5)
        .map(({ element, box }) => `${element.className || element.tagName} ${element.textContent!.slice(0, 20)} ${Math.round(box.width)}×${Math.round(box.height)}`),
    );
  for (const address of ['./', './#/kit', './#/new', './#/about']) {
    await page.goto(address);
    await expect(page.getByRole('heading', { level: 1, includeHidden: true })).toHaveCount(1);
    expect(await small(), address).toEqual([]);
  }
  await openExample(page);
  expect(await small(), 'project').toEqual([]);
});
