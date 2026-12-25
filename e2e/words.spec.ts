import type { Page } from '@playwright/test';
import { createProject, defaultLanguage, newSource, type Decision, type Project } from '@spellseed/core';
import { EXAMPLE, expect, goToPlace, holdable, openExample, openProject, reloadWhenSaved, switchLanguage, test, whileBusy } from './support.ts';

const YORUBA = { ...defaultLanguage('yo'), name: 'Yorùbá', englishName: 'Yoruba' };

/** A project with one text, and the words that somebody has said yes to. */
function projectWith(text: string, yes: string[] = []): Project {
  return {
    ...createProject(YORUBA, { title: 'Ìwé mi' }),
    sources: [newSource({ title: 'Ìwé kan', text }, YORUBA)],
    decisions: new Map(yes.map((word): [string, Decision] => [word, { word, verdict: 'yes' }])),
  };
}

const word = (page: Page) => page.locator('.ask-word .word');
const news = (page: Page) => page.locator('.one-by-one > [role=status]');
const answer = (page: Page, name: string) => page.locator('.ask-answers').getByRole('button', { name, exact: true });

/** Opens the address that a link to this word has. */
async function goToWord(page: Page, wanted: string): Promise<void> {
  await page.goto(`${page.url().split('?')[0]}?word=${wanted}`);
  await expect(word(page)).toHaveText(wanted);
}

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
  await page.keyboard.press('ControlOrMeta+z');
  await expect(page.getByText(`Undone: keeping out “${second}”`)).toBeVisible();
  await expect(word(page)).toHaveText(second);
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await expect(page.getByText(`Done again: keeping out “${second}”`)).toBeVisible();
});

test('goes back to the right word when steps are taken back faster than the screen can follow', async ({ page }) => {
  await openExample(page);
  const words = [await nextWord(page)];
  for (const key of ['y', 'n', 'l']) {
    await page.keyboard.press(key);
    words.push(await nextWord(page, words.at(-1)));
  }
  // As when somebody holds the keys down on a slow computer.
  await page.evaluate(() => {
    for (let times = 0; times < 2; times++) {
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', code: 'KeyZ', ctrlKey: true, bubbles: true, cancelable: true }));
    }
  });
  await expect(page.getByText(`Undone: keeping out “${words[1]}”`)).toBeVisible();
  await expect(word(page)).toHaveText(words[1]!);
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
  // The field takes over at once: whoever types fast gives no answer to the word.
  await page.keyboard.type('eyunnyl');
  const field = page.getByRole('textbox', { name: 'It should be' });
  await expect(field).toHaveValue('yunnyl');
  await expect(word(page)).toHaveText(first);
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
  await reloadWhenSaved(page);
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

test('a name in the list does not answer for the same word in small letters', async ({ page }) => {
  await openProject(page, projectWith('Mo dé lagos. Mo rí lagos.', ['Lagos', 'mo', 'dé', 'rí']));
  await expect(word(page)).toHaveText('lagos');
  await page.getByRole('button', { name: 'It should be “Lagos”' }).click();
  await expect(news(page)).toContainText('“lagos” stays out, and “Lagos” is suggested in its place.');
  await expect(page.getByRole('heading', { name: 'Nothing left to ask' })).toBeVisible();
  await page.getByRole('button', { name: 'All words' }).click();
  await page.getByLabel('Search').fill('lagos');
  await expect(page.locator('.word-row-word')).toHaveText(['lagos', 'Lagos']);
  await expect(page.locator('.word-row-standing')).toHaveText(['Kept out, should be “Lagos”', 'Accepted']);
  // The dictionary knows the difference.
  await goToPlace(page, 'try');
  await page.getByRole('textbox', { name: /^Your text in/ }).fill('Mo dé lagos. Mo rí Lagos.');
  await expect(page.locator('.try-result > :not([data-hidden])')).toHaveText('1 of 6 words is not in the list');
});

test('a yes counts also after a yes with a capital', async ({ page }) => {
  // At the beginning of a sentence nobody can tell whether it is a name.
  await openProject(page, projectWith('Ama wá.', ['wá']));
  await expect(word(page)).toHaveText('ama');
  await page.getByRole('button', { name: 'Yes, but written “Ama”' }).click();
  await page.keyboard.press('ArrowLeft');
  await answer(page, 'Yes').click();
  await page.getByRole('button', { name: 'All words' }).click();
  await expect(page.locator('.word-row-word')).toHaveText(['ama', 'wá']);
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
  const says = rule.locator('.turns > :not([data-hidden])');
  const count = async () => Number((await says.textContent())!.match(/[\d,]+/)![0].replace(',', ''));
  await expect(says).toContainText('Nobody has checked them.');
  const atThree = await count();
  const number = rule.getByRole('spinbutton', { name: 'Accept words without asking from this many occurrences' });
  await number.fill('6');
  await number.press('Enter');
  await expect.poll(count).toBeLessThan(atThree);
  const atSix = await count();
  await number.fill('1');
  // Another window comes to the front. Browsers send this to the field as well, although it keeps the focus.
  await number.evaluate((field) => {
    field.dispatchEvent(new Event('change', { bubbles: true }));
    field.dispatchEvent(new FocusEvent('blur'));
  });
  await expect(number).toHaveValue('1');
  await number.press('Tab');
  await expect(number).toHaveValue('6');
  // Also when somebody goes elsewhere with the caret still in the field.
  await number.fill('5');
  await page.goBack();
  await expect(page.getByRole('button', { name: EXAMPLE })).toBeVisible();
  await page.goForward();
  await expect(number).toHaveValue('5');
  await number.fill('6');
  await number.press('Enter');
  await expect.poll(count).toBe(atSix);

  await rule.getByRole('button', { name: `Show these ${atSix} words` }).click();
  await expect(page.getByRole('button', { name: 'All words' })).toBeFocused();
  await expect(page.getByRole('combobox', { name: 'Show' })).toHaveValue('auto');
  // Single ones can be taken out again.
  await page.locator('.word-row-word').first().click();
  await page.getByRole('dialog').getByRole('button', { name: 'No', exact: true }).click();
  await expect(says).toContainText(`${atSix - 1} words got in this way.`);

  await rule.getByRole('checkbox', { name: 'Accept frequent words without asking' }).uncheck();
  await expect(rule).toContainText('Every word waits for your answer');
  await page.keyboard.press('ControlOrMeta+z');
  await expect(says).toContainText(`${atSix - 1} words got in this way.`);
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
  await page.keyboard.press('ControlOrMeta+z');
  await page.keyboard.press('ControlOrMeta+z');
  // The rows stay while somebody works in the list. Whoever comes back finds it put together anew.
  await expect(page.locator('.word-list-count')).toContainText('0 words');
  await expect(rows).toHaveCount(total - 1);
  await expect(page.locator('[data-standing=no]')).toHaveCount(0);
  await goToPlace(page, 'texts');
  await goToPlace(page, 'words');
  await expect(page.getByText('No word fits this search.')).toBeVisible();
});

test('two presses on a slow computer change many words in one step', async ({ page }) => {
  await holdable(page);
  await openProject(page, projectWith('ilé ọmọ ìwé'));
  await page.getByRole('button', { name: 'All words' }).click();
  await page.getByRole('button', { name: 'Select all 3' }).click();
  const accept = () => page.getByRole('button', { name: 'Accept 3 words' }).click();
  await whileBusy(page, accept, accept);
  await expect(page.locator('[data-standing=yes]')).toHaveCount(3);
  await page.keyboard.press('ControlOrMeta+z');
  await expect(page.locator('[data-standing=open]')).toHaveCount(3);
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
  // The name stands far below the word: the first press brings the word back into view.
  await page.keyboard.press('y');
  await expect(word(page)).toBeInViewport();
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
  await page.keyboard.press('ControlOrMeta+z');
  await expect(page.getByText(/^Undone: keeping out \d+ word|^Undone: keeping out “/)).toBeVisible();
});

test('a word is not asked about any more when it has its answer with others', async ({ page }) => {
  await openExample(page);
  await nextWord(page);
  await goToWord(page, 'with');
  await page.keyboard.press('n');
  await nextWord(page, 'with');
  await goToWord(page, 'this');
  await page.locator('.ask-similar').getByRole('button', { name: 'Answer for all of them' }).click();
  await page.getByRole('dialog').getByRole('button', { name: /^Keep out \d+ words/ }).click();
  await nextWord(page, 'this');
});

test('the button beside an answer takes back that answer and no other step', async ({ page }) => {
  await openExample(page);
  await nextWord(page);
  await page.goto(`${page.url()}?word=with`);
  await expect(word(page)).toHaveText('with');
  await page.keyboard.press('n');
  await page.locator('.ask-similar').getByRole('button', { name: 'Answer for all of them' }).click();
  await page.getByRole('dialog').getByRole('button', { name: /^Keep out \d+ words/ }).click();
  const beside = page.locator('.ask-last').getByRole('button', { name: 'Undo' });
  await beside.click();
  await expect(page.getByText('Other steps came after this one.')).toBeVisible();
  await page.keyboard.press('ControlOrMeta+z');
  await expect(page.getByText(/^Undone: keeping out \d+ words/)).toBeVisible();

  const asked = await word(page).textContent();
  await answer(page, 'Yes').click();
  await beside.click();
  await expect(page.getByText(`Undone: accepting “${asked}”`)).toBeVisible();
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
  await reloadWhenSaved(page);
  await expect(page.getByRole('heading', { name: 'Nothing left to ask' })).toBeVisible();
  await expect(page.getByText('That is not the whole language')).toBeVisible();
  await page.locator('.finished').getByRole('link', { name: 'Endings' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Endings');
});

test('passing by the last word leads to the end as well', async ({ page }) => {
  await openProject(page, projectWith('ilé ilé ọmọ ọmọ wá', ['wá']));
  const passed = page.getByText(/^You passed by \d words? without an answer/);
  await nextWord(page);
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await expect(passed).toHaveText('You passed by 2 words without an answer.');
  // Words that got in since are not waiting any more.
  await page.getByRole('button', { name: 'Accept words seen twice' }).click();
  await expect(passed).toBeHidden();
  await page.keyboard.press('ControlOrMeta+z');
  await expect(passed).toBeVisible();

  await page.getByRole('button', { name: 'Go back to them' }).click();
  const first = await nextWord(page);
  await page.keyboard.press('l');
  await nextWord(page, first);
  await page.keyboard.press('l');
  await page.locator('.finished').getByRole('button', { name: 'Look at them now' }).click();
  await nextWord(page);
  await page.keyboard.press('l');
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('heading', { name: 'You have looked at all the words you put off' })).toBeVisible();
});

/** Seen as somebody sees it who has just come to the place and has not scrolled. */
for (const [width, height] of [[1366, 650], [1280, 660], [360, 640]] as const) {
  test(`the word and its answers are in view at ${width} × ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await openProject(page, projectWith('Gbogbo ènìyàn ni a bí ní òmìnira; iyì àti ẹ̀tọ́ kọ̀ọ̀kan sì dọ́gba.'));
    await expect(word(page)).toBeInViewport({ ratio: 1 });
    await expect(answer(page, 'Yes')).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => scrollY)).toBe(0);
    await openExample(page);
    await expect(word(page)).toBeInViewport({ ratio: 1 });
  });
}

test('a key does not answer about a word that is out of sight', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 660 });
  await openExample(page);
  const first = await nextWord(page);
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
  await expect(word(page)).not.toBeInViewport();
  await page.keyboard.press('y');
  await expect(word(page)).toBeInViewport({ ratio: 1 });
  await expect(word(page)).toHaveText(first);
  await page.keyboard.press('y');
  await nextWord(page, first);
  await expect(news(page)).toContainText(`“${first}” is in the list now.`);
});

/** What is really drawn of a text, and not the box around it. */
const drawn = (page: Page, selector: string) =>
  page.locator(selector).evaluateAll((elements) =>
    elements.map((element) => {
      const range = document.createRange();
      range.selectNodeContents(element);
      const { left, right, top, bottom } = range.getBoundingClientRect();
      const box = element.getBoundingClientRect();
      return { left: Math.max(left, box.left), right: Math.min(right, box.right), top, bottom };
    }),
  );

const UYGHUR = { ...defaultLanguage('ug'), name: 'ئۇيغۇرچە', englishName: 'Uyghur' };
for (const [name, language, text, tag] of [
  ['a right-to-left language in English', UYGHUR, 'ھەممە ئادەم زاتىدىنلا ئەركىن ئىززەت ھوقۇقتا باپباراۋەر مەسئۇلىيەتچانلىقىمىزدىنمىكىن', 'en'],
  ['a left-to-right language in Arabic', YORUBA, 'Gbogbo ènìyàn ni a bí ní òmìnira ẹ̀rí-ọkàn-àti-làákàyè-gbogbo-wa', 'ar'],
] as const) {
  test(`the count stands beside the word and not on it: ${name}`, async ({ page }) => {
    await openProject(page, { ...createProject(language, { title: 'x' }), sources: [newSource({ title: 'x', text }, language)] });
    await page.setViewportSize({ width: 360, height: 700 });
    if (tag !== 'en') await switchLanguage(page, tag);
    await page.locator('.ways button').last().click();
    await page.locator('.word-row-word').first().waitFor();
    for (const width of [320, 360, 412, 600]) {
      await page.setViewportSize({ width, height: 700 });
      const words = await drawn(page, '.word-row-word .user-text');
      const counts = await drawn(page, '.word-row-count');
      expect(words.length).toBeGreaterThan(5);
      expect(counts).toHaveLength(words.length);
      for (const [index, one] of words.entries()) {
        const other = counts[index]!;
        const isApart = one.right <= other.left || other.right <= one.left || one.bottom <= other.top || other.bottom <= one.top;
        expect(isApart, `row ${index} at ${width}: ${JSON.stringify([one, other])}`).toBe(true);
      }
    }
  });
}

test('the answers fit into their buttons at 400% zoom', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await openExample(page);
  for (const tag of ['en', 'es', 'fr', 'pt', 'ru', 'hy', 'ar']) {
    await switchLanguage(page, tag);
    // Measured, because browsers do not agree on the scrollWidth of a button.
    const tooWide = await page.locator('.ask-answers button').evaluateAll((buttons) =>
      (buttons as HTMLElement[]).filter((button) => {
        const content = document.createRange();
        content.selectNodeContents(button);
        const { paddingLeft, paddingRight, borderLeftWidth, borderRightWidth } = getComputedStyle(button);
        const around = [paddingLeft, paddingRight, borderLeftWidth, borderRightWidth].reduce((sum, width) => sum + parseFloat(width), 0);
        return content.getBoundingClientRect().width > button.getBoundingClientRect().width - around + 0.5;
      }).map(({ innerText }) => innerText));
    expect(tooWide, tag).toEqual([]);
  }
});

test.describe('words seen twice', () => {
  const offer = (page: Page) => page.locator('.seen-twice');

  test('are offered with what that brings and costs, and go in as one step', async ({ page }) => {
    await openProject(page, projectWith('ilé ilé ilé ọmọ ọmọ ọja ọja bàtà'));
    await expect(offer(page)).toContainText('Were your texts written with care?');
    await expect(offer(page)).toContainText('That is 2 more words.');
    await expect(offer(page)).toContainText('Leave it at three if the texts were read from paper by a machine.');
    await offer(page).getByRole('button', { name: 'Show these 2 words' }).click();
    const dialog = page.getByRole('dialog', { name: '2 words seen twice' });
    await expect(dialog.locator('.user-text')).toHaveCount(2);
    await dialog.getByRole('button', { name: 'Accept words seen twice' }).click();
    const number = page.getByRole('spinbutton', { name: 'Accept words without asking from this many occurrences' });
    await expect(number).toHaveValue('2');
    await expect(offer(page)).toHaveCount(0);
    await expect(page.locator('.rule .turns > :not([data-hidden])')).toContainText('3 words got in this way.');
    await page.keyboard.press('ControlOrMeta+z');
    await expect(number).toHaveValue('3');
    await expect(offer(page)).toContainText('That is 2 more words.');
  });

  test('are not offered for a long text, where three is safer', async ({ page }) => {
    const project = projectWith(`${'ilé wa dára '.repeat(33_400)} ọmọ ọmọ`);
    await openProject(page, project);
    await expect(page.locator('.rule .turns > :not([data-hidden])')).toContainText('3 words got in this way.');
    await expect(offer(page)).toHaveCount(0);
    const number = page.getByRole('spinbutton', { name: 'Accept words without asking from this many occurrences' });
    await number.fill('2');
    await number.press('Enter');
    await expect(offer(page)).toContainText('Your texts have more than 100,000 words now. From there on three is safer');
    await offer(page).getByRole('button', { name: 'Ask about words seen twice' }).click();
    await expect(number).toHaveValue('3');
  });
});
