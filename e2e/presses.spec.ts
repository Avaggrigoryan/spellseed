import type { Locator, Page } from '@playwright/test';
import { EXAMPLE, expect, test } from './support.ts';

const button = (page: Page) => page.getByRole('button', { name: EXAMPLE });

/** In the page: a result that comes in above the thing to press, and the clicks so far. */
declare const inPage: { arrive(): void; clicks: { on: number; elsewhere: number } };

/** Before each press on something else. */
const watch = (what: Locator) =>
  what.evaluate((element) => {
    const clicks = { on: 0, elsewhere: 0 };
    addEventListener('click', ({ target }) => clicks[element.contains(target as Node) ? 'on' : 'elsewhere']++);
    const arrive = () => {
      const result = document.createElement('p');
      result.style.blockSize = '200px';
      // Close by: when something arrives above the part of the page that is seen, browsers scroll along, and nothing moves.
      (element.closest('.row, .choices, .field, p, li') ?? element).before(result);
    };
    Object.assign(window, { inPage: { arrive, clicks } });
  });
const clicks = (page: Page) => page.evaluate(() => inPage.clicks);

/** The button goes down on it, something comes in above, and the button comes up. */
async function pressWhileItMoves(page: Page, what: Locator): Promise<void> {
  await what.hover();
  const { y, height } = (await what.boundingBox())!;
  await page.mouse.down();
  await page.evaluate(() => inPage.arrive());
  expect((await what.boundingBox())!.y, 'below the pointer').toBeGreaterThan(y + height / 2);
  await page.mouse.up();
}

test('a press counts for the button on which it began, also when that is somewhere else by then', async ({ page }) => {
  await page.goto('./');
  await watch(button(page));
  await pressWhileItMoves(page, button(page));
  expect(await clicks(page)).toEqual({ on: 1, elsewhere: 0 });
  await expect(page.getByRole('heading', { level: 1, name: 'Words' })).toBeVisible();
});

test('a press counts also when the page moves before anybody hears of it', async ({ page }) => {
  await page.goto('./');
  await watch(button(page));
  // Safari 16 does this when it corrects its own layout: it has found the button, and then it moves the page.
  await page.evaluate(() => addEventListener('pointerdown', () => inPage.arrive(), { capture: true, once: true }));
  await button(page).hover();
  await page.mouse.down();
  await page.mouse.up();
  expect(await clicks(page)).toEqual({ on: 1, elsewhere: 0 });
});

test('the same is true for links, boxes and their words, and the names of fields', async ({ page }) => {
  await page.goto('./#/kit');
  const words = page.locator('.choice', { has: page.getByRole('checkbox', { disabled: false }) }).first();
  const box = words.getByRole('checkbox');
  const before = await box.isChecked();
  for (const [what, checked] of [[words.locator('span').first(), !before], [box, before]] as const) {
    await watch(words);
    await pressWhileItMoves(page, what);
    await expect(box, 'changed once').toBeChecked({ checked });
  }

  const other = page.locator('.choice', { has: page.getByRole('radio', { checked: false }) }).first();
  const choice = await other.getByRole('radio').elementHandle();
  await watch(other);
  await pressWhileItMoves(page, other.locator('span').first());
  expect(await choice!.isChecked()).toBe(true);

  const field = page.getByRole('textbox').first();
  const name = page.locator(`label[for="${await field.getAttribute('id')}"]`);
  await watch(name);
  await pressWhileItMoves(page, name);
  await expect(field).toBeFocused();

  await page.goto('./');
  const link = page.getByRole('link', { name: 'Licence and credits' });
  await watch(link);
  await pressWhileItMoves(page, link);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Licence and credits');
});

test('a link that somebody wanted in another tab does not open in this one', async ({ page }) => {
  await page.goto('./');
  const link = page.getByRole('link', { name: 'Licence and credits' });
  await watch(link);
  await page.keyboard.down('ControlOrMeta');
  await pressWhileItMoves(page, link);
  await page.keyboard.up('ControlOrMeta');
  expect(await clicks(page)).toEqual({ on: 0, elsewhere: 1 });
});

test('the second half of a double click stays one', async ({ page }) => {
  await page.goto('./#/kit');
  const toggle = page.getByRole('button', { name: 'Stays pressed' });
  await watch(toggle);
  await toggle.evaluate((element) => {
    const seen: number[] = [];
    element.addEventListener('click', (event) => seen.push((event as MouseEvent).detail));
    Object.assign(window, { seen });
  });
  await toggle.click();
  await toggle.hover();
  await page.mouse.down({ clickCount: 2 });
  await page.evaluate(() => inPage.arrive());
  await page.mouse.up({ clickCount: 2 });
  // Some buttons only answer to the first half, because something else has taken its place by the second.
  expect(await page.evaluate(() => (window as unknown as { seen: number[] }).seen)).toEqual([1, 2]);
});

test('whoever moves away before letting go has not pressed the button', async ({ page }) => {
  await page.goto('./');
  await watch(button(page));
  const { x, y, height } = (await button(page).boundingBox())!;
  const pressAndLeave = async (meanwhile: () => Promise<void>) => {
    await page.mouse.move(x + 20, y + 20);
    await page.mouse.down();
    await meanwhile();
    await page.mouse.move(x + 20, y + height + 20);
    await page.mouse.up();
  };
  await pressAndLeave(async () => undefined);
  await pressAndLeave(() => page.evaluate(() => inPage.arrive()));
  expect((await clicks(page)).on).toBe(0);
  // And the next press is a new one.
  await button(page).click();
  expect((await clicks(page)).on).toBe(1);
});

test.describe('with a finger', () => {
  test.use({ hasTouch: true });

  test('a press counts for its button, too', async ({ page }) => {
    await page.goto('./');
    await watch(button(page));
    // As when a field is left and tidies up.
    await page.evaluate(() => addEventListener('mousedown', () => inPage.arrive(), { once: true }));
    await button(page).tap();
    expect(await clicks(page)).toEqual({ on: 1, elsewhere: 0 });
    await expect(page.getByRole('heading', { level: 1, name: 'Words' })).toBeVisible();
  });
});
