import type { Page } from '@playwright/test';
import { createProject, defaultLanguage, newSource, type Project } from '@spellseed/core';
import { EXAMPLE, expect, goToPlace, openExample, openProject, test } from './support.ts';

const YORUBA = { ...defaultLanguage('yo'), name: 'Yorùbá', englishName: 'Yoruba' };

function projectWith(text: string): Project {
  return { ...createProject(YORUBA, { title: 'Ìwé mi' }), sources: [newSource({ title: 'Ìwé kan', text }, YORUBA)] };
}

const word = (page: Page) => page.locator('.ask-word .word');
const news = (page: Page) => page.locator('.one-by-one > [role=status]');
const answer = (page: Page, name: string) => page.locator('.ask-answers').getByRole('button', { name, exact: true });

/** The word being asked about, once it is another one than before. */
async function nextWord(page: Page, before = ''): Promise<string> {
  await expect(word(page)).not.toHaveText(before);
  return (await word(page).textContent())!;
}

test('answers with single keys, and takes answers back', async ({ page }) => {
  await openExample(page);
  const first = await nextWord(page);
  await expect(page.locator('.page-sheet [data-here]').first()).toHaveText(first, { ignoreCase: true });

  await page.keyboard.press('y');
  const second = await nextWord(page, first);
  await expect(news(page)).toContainText(`“${first}” is in the list now.`);
  await expect(news(page)).toContainText(`Next word: “${second}”`);
  await page.keyboard.press('n');
  const third = await nextWord(page, second);
  await expect(news(page)).toContainText(`“${second}” stays out of the list.`);
  await page.keyboard.press('l');
  const fourth = await nextWord(page, third);
  await expect(page.getByText('You put off 1 word.')).toBeVisible();

  await page.keyboard.press('ArrowRight');
  await nextWord(page, fourth);
  await page.keyboard.press('ArrowLeft');
  await expect(word(page)).toHaveText(fourth);
  await page.keyboard.press('ArrowLeft');
  await expect(word(page)).toHaveText(third);
  await expect(answer(page, 'Later')).toHaveAttribute('aria-pressed', 'true');

  await page.keyboard.press('u');
  await expect(page.getByText(`Undone: putting off “${third}”`)).toBeVisible();
  await expect(answer(page, 'Later')).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.press('Control+z');
  await expect(page.getByText(`Undone: keeping out “${second}”`)).toBeVisible();
  await expect(word(page)).toHaveText(second);
  await page.keyboard.press('Control+Shift+z');
  await expect(page.getByText(`Done again: keeping out “${second}”`)).toBeVisible();
});

test('shows the next word before the recount is finished', async ({ page }) => {
  await openExample(page);
  await nextWord(page);
  // Five answers in five frames. No recount is that fast, so the words have to be there already.
  const seen = await page.evaluate(async () => {
    const shown = () => document.querySelector('.ask-word')!.textContent;
    const frame = () => new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve)));
    const words = [shown()];
    for (let turn = 0; turn < 5; turn++) {
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'y', code: 'KeyY', bubbles: true }));
      await frame();
      words.push(shown());
    }
    return words;
  });
  expect(new Set(seen).size).toBe(6);
});

test('does not say that nothing is left before the first word is there', async ({ page }) => {
  await page.goto('./');
  await page.evaluate(() => {
    new MutationObserver(() => {
      if (document.querySelector('.finished')) document.body.dataset.saidFinished = 'true';
    }).observe(document.body, { childList: true, subtree: true });
  });
  await page.getByRole('button', { name: EXAMPLE }).click();
  await nextWord(page);
  await expect(page.locator('body')).not.toHaveAttribute('data-said-finished');
});

test('keys do not answer while somebody writes, and can be switched off', async ({ page }) => {
  await openExample(page);
  const first = await nextWord(page);
  await page.keyboard.press('e');
  const field = page.getByRole('textbox', { name: 'It should be' });
  await expect(field).toBeFocused();
  await page.keyboard.press('Control+a');
  await page.keyboard.type('yunnyl');
  await expect(word(page)).toHaveText(first);
  await expect(field).toHaveValue('yunnyl');
  await page.keyboard.press('Escape');
  await expect(field).toHaveCount(0);
  await expect(word(page)).toHaveText(first);

  // With a modifier, a key belongs to the browser.
  await page.keyboard.press('Alt+y');
  await page.keyboard.press('Shift+Tab');
  await expect(word(page)).toHaveText(first);

  await page.getByRole('checkbox', { name: 'Answer with single keys' }).uncheck();
  await expect(page.locator('kbd')).toHaveCount(0);
  await page.locator('body').press('y');
  await page.locator('body').press('ArrowRight');
  await expect(word(page)).toHaveText(first);
  await page.reload();
  await expect(page.getByRole('checkbox', { name: 'Answer with single keys' })).not.toBeChecked();
});

test('the focus stays where it is, from word to word', async ({ page }) => {
  await openExample(page);
  let last = await nextWord(page);
  await answer(page, 'Yes').focus();
  for (let turn = 0; turn < 4; turn++) {
    await page.keyboard.press(turn % 2 ? 'Enter' : 'Space');
    last = await nextWord(page, last);
    await expect(answer(page, 'Yes')).toBeFocused();
    await expect(news(page)).toContainText(`Next word: “${last}”`);
  }
});

test('corrects a word, with the likely one at hand or a free one', async ({ page }) => {
  await openProject(page, projectWith(`${'ìgbàgbọ́ '.repeat(9)} ọjọ́ ọjọ́ igbàgbọ́ ọja`));
  const list = page.getByRole('button', { name: 'All words' });
  await page.goto(`${page.url()}?word=igbàgbọ́`);
  await expect(word(page)).toHaveText('igbàgbọ́');
  await expect(page.getByText('It is one small change away from “ìgbàgbọ́”, which occurs 9 times.')).toBeVisible();
  await expect(page.locator('.word-sentences')).toContainText('ọjọ́ igbàgbọ́ ọja');
  await page.getByRole('button', { name: 'It should be “ìgbàgbọ́”' }).click();
  await expect(news(page)).toContainText('“igbàgbọ́” stays out, and “ìgbàgbọ́” is suggested in its place.');

  const now = await nextWord(page, 'igbàgbọ́');
  await page.getByRole('button', { name: 'Write what it should be' }).click();
  const field = page.getByRole('textbox', { name: 'It should be' });
  await field.fill('two words');
  await page.keyboard.press('Enter');
  await expect(page.getByText('This is not one word.')).toBeVisible();
  await field.fill(now);
  await page.keyboard.press('Enter');
  await expect(page.getByText('This is the same word.')).toBeVisible();
  await field.fill('ọjà');
  await page.keyboard.press('Enter');
  await expect(news(page)).toContainText(`“${now}” stays out, and “ọjà” is suggested in its place.`);

  await list.click();
  await expect(page.getByText('Kept out, should be “ìgbàgbọ́”')).toBeVisible();
  await expect(page.getByText('Kept out, should be “ọjà”')).toBeVisible();
});

test('a word on the page opens here, and the page follows the answer', async ({ page }) => {
  await openExample(page);
  await goToPlace(page, 'endings');
  const underlined = page.locator('.page-sheet .squiggle:not([data-known=true])').first();
  const chosen = (await underlined.textContent())!;
  await underlined.click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Words');
  await expect(word(page)).toHaveText(chosen, { ignoreCase: true });
  const count = page.locator('.page-sheet-count');
  const before = await count.textContent();
  await answer(page, 'Yes').click();
  await nextWord(page, chosen);
  await expect(count).not.toHaveText(before!);
  await expect(page).toHaveURL(/\/words$/);
});

test('says what the automatic rule does, and lets people change it', async ({ page }) => {
  await openExample(page);
  const rule = page.locator('.rule');
  const count = async () => Number((await rule.locator('.reading').first().textContent())!.match(/[\d,]+/)![0].replace(',', ''));
  await expect(rule).toContainText('Nobody has checked them.');
  const atThree = await count();
  const number = rule.getByRole('spinbutton', { name: 'Accept words without asking from this many occurrences' });
  await number.fill('6');
  await number.press('Enter');
  await expect.poll(count).toBeLessThan(atThree);
  const atSix = await count();
  await number.fill('1');
  await number.press('Tab');
  await expect(number).toHaveValue('6');

  await rule.getByRole('button', { name: `Show these ${atSix} words` }).click();
  await expect(page.getByRole('button', { name: 'All words' })).toBeFocused();
  await expect(page.getByRole('combobox', { name: 'Show' })).toHaveValue('auto');
  // Single ones can be taken out again.
  await page.locator('.word-row-word').first().click();
  await page.getByRole('dialog').getByRole('button', { name: 'No', exact: true }).click();
  await expect(rule).toContainText(`${atSix - 1} words got in this way.`);

  await rule.getByRole('checkbox', { name: 'Accept frequent words without asking' }).uncheck();
  await expect(rule).toContainText('Every word waits for your answer');
  await page.keyboard.press('Control+z');
  await expect(rule).toContainText(`${atSix - 1} words got in this way.`);
});

test('finds words and changes many at once', async ({ page }) => {
  await openExample(page);
  await page.getByRole('button', { name: 'All words' }).click();
  await page.getByLabel('Search').fill('osht');
  const rows = page.locator('.word-row-word');
  await expect(rows.first()).toHaveText(/ösht|osht/i);
  await expect(page.getByText(/^\d+ words$/)).toBeVisible();
  await page.getByRole('button', { name: /^Select all \d+$/ }).click();
  // All but one.
  const spared = (await rows.first().textContent())!;
  await page.getByRole('checkbox', { name: `Select “${spared}”` }).uncheck();
  const total = Number((await page.locator('.word-list-count strong').textContent())!.match(/of (\d+)/)![1]);
  await page.getByRole('button', { name: `Keep out ${total - 1} words` }).click();
  await expect(page.locator('[data-standing=no]')).toHaveCount(total - 1);
  await expect(page.locator('.word-list-change')).toHaveCount(0);

  await page.getByLabel('Search').fill('');
  await page.getByLabel('Show').selectOption('no');
  await expect(page.locator('.word-list-count')).toContainText(`${total - 1} words`);
  await page.getByRole('checkbox', { name: /^Select/ }).first().check();
  await page.getByRole('button', { name: 'Take back the answers' }).click();
  await expect(page.locator('.word-list-count')).toContainText(`${total - 2} word`);
  await page.keyboard.press('Control+z');
  await page.keyboard.press('Control+z');
  await expect(page.getByText('No word fits this search.')).toBeVisible();
});

test('adds words by hand', async ({ page }) => {
  await openProject(page, projectWith('ilé ọmọ'));
  await page.getByRole('button', { name: 'All words' }).click();
  await page.getByRole('button', { name: 'Add words' }).click();
  const dialog = page.getByRole('dialog', { name: 'Add words by hand' });
  await dialog.getByRole('textbox').fill('bàtà, ìyá\nìyá 12');
  await dialog.getByRole('button', { name: 'Add 2 words' }).click();
  await expect(page.locator('.word-row-word')).toHaveText([/ilé|ọmọ/, /ilé|ọmọ/, 'bàtà', 'ìyá']);
  await page.locator('.word-row-word').last().click();
  await expect(page.getByRole('dialog')).toContainText('In none of your texts');
  await expect(page.getByRole('dialog')).toContainText('Somebody added this word by hand.');
});

test('keeps who decided when somebody gives a name', async ({ page }) => {
  await openProject(page, projectWith('ilé ọmọ ìwé'));
  await page.getByRole('button', { name: 'Add your name' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('It does not go into the finished dictionary.');
  await dialog.getByRole('textbox').fill('Adé');
  await page.keyboard.press('Enter');
  await expect(page.getByText('Your answers are saved with the name Adé.')).toBeVisible();
  const first = await nextWord(page);
  await page.keyboard.press('y');
  await nextWord(page, first);
  await page.keyboard.press('ArrowLeft');
  await expect(page.getByText(/^Decided by Adé on /)).toBeVisible();
});

test('answers for words with the same odd letters together', async ({ page }) => {
  await openExample(page);
  await nextWord(page);
  // One of the last words of the example, and there are others with its letters.
  await page.goto(`${page.url()}?word=with`);
  await expect(word(page)).toHaveText('with');
  await page.keyboard.press('n');
  const offer = page.locator('.ask-similar');
  const [, count, letters] = (await offer.textContent())!.match(/^(\d+) other words have “(.+)” too/)!;
  await offer.getByRole('button', { name: 'Answer for all of them' }).click();
  const dialog = page.getByRole('dialog', { name: `Words with “${letters}”` });
  await expect(dialog.getByRole('checkbox')).toHaveCount(Number(count));
  await dialog.getByRole('checkbox').first().uncheck();
  await dialog.getByRole('button', { name: new RegExp(`^Keep out ${Number(count) - 1} word`) }).click();
  await expect(dialog).toHaveCount(0);
  await expect(offer).toHaveCount(0);
  await page.keyboard.press('Control+z');
  await expect(page.getByText(/^Undone: keeping out \d+ word|^Undone: keeping out “/)).toBeVisible();
});

test('comes to an end, and says what is next', async ({ page }) => {
  await openProject(page, projectWith('ilé ọmọ ìwé'));
  const first = await nextWord(page);
  await expect(page.getByText('The next 3 answers cover about 100% of your text.')).toBeVisible();
  await page.keyboard.press('l');
  const second = await nextWord(page, first);
  await page.keyboard.press('ArrowRight');
  await nextWord(page, second);
  await page.keyboard.press('y');
  await expect(page.getByRole('heading', { name: 'Every word has been asked about once' })).toBeVisible();
  await expect(page.getByText('You passed by 1 word without an answer.')).toBeVisible();
  await page.getByRole('button', { name: 'Go back to it' }).click();
  await expect(word(page)).toHaveText(second);
  await page.keyboard.press('n');
  await page.locator('.finished').getByRole('button', { name: 'Look at it now' }).click();
  await expect(word(page)).toHaveText(first);
  await page.keyboard.press('y');
  await expect(page.getByRole('heading', { name: 'You have looked at all the words you put off' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Nothing left to ask' })).toBeVisible();
  await expect(page.getByText('That is not the whole language')).toBeVisible();
  await page.locator('.finished').getByRole('link', { name: 'Endings' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Endings');
});
