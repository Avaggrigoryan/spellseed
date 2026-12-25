import type { Page } from '@playwright/test';
import { expect, expectNoSidewaysScroll, holdable, makeProject, openExample, reloadWhenSaved, test, whileBusy } from './support.ts';

const file = (name: string, content: string) => ({ name, mimeType: 'text/plain', buffer: Buffer.from(content) });
const thePage = (page: Page) => page.getByRole('complementary', { name: 'The page' });
const section = (page: Page, name: string | RegExp) => page.locator('section').filter({ has: page.getByRole('heading', { level: 2, name }) });
const setting = (page: Page, name: string) => page.locator('.letter-setting').filter({ has: page.getByRole('heading', { level: 3, name, exact: true }) });

async function lettersOf(page: Page, search: string, text: string): Promise<void> {
  await makeProject(page, search, search);
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Choose files' }).click();
  await (await chooser).setFiles([file('text.txt', text)]);
  await expect(page.locator('.text-row')).toHaveCount(1);
  await page.getByRole('link', { name: 'Letters', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Unusual letters' })).toBeVisible();
}

/** Two of the words have a Latin letter in them that looks like the Cyrillic one: æ and a. */
const OSSETIAN = 'Адӕймаг райгуырд сӕрибарӕй. Уыдон ӕххӕст сты зонд ӕмӕ намысӕй. Aдӕймаг Google зоны, ӕмæ зонд дӕр.';

test('shows look-alike letters the way a computer sees them', async ({ page }) => {
  await lettersOf(page, 'oss', OSSETIAN);
  const seen = section(page, 'What the computer sees');
  await expect(seen).toContainText('2 different words');
  const first = seen.locator('.mixed-words > li').first();
  await expect(first.locator('.cell[data-other]')).toHaveCount(1);
  await expect(first.locator('.cell[data-other]')).toContainText('Latin');
  await expect(first).toContainText('Read as Адӕймаг');

  // Without the repair there are two words where a person sees one.
  await setting(page, 'Letters that look alike').getByRole('checkbox').uncheck();
  await expect(setting(page, 'Letters that look alike')).toContainText('2 places in your texts would be read differently');
  await setting(page, 'Letters that look alike').getByRole('button', { name: 'Change 2 places' }).click();
  const twins = section(page, 'Unusual letters').getByRole('listitem').filter({ hasText: 'though it looks like' });
  await expect(twins.first()).toContainText('To a computer they are two different letters');
});

test('letters of another alphabet are one question', async ({ page }) => {
  await lettersOf(page, 'oss', OSSETIAN);
  const unusual = section(page, 'Unusual letters');
  await expect(unusual).toContainText('1 word has Latin letters');
  await expect(unusual.locator('mark')).toHaveText(['G', 'o', 'o', 'g', 'l', 'e']);
  await unusual.getByRole('button', { name: 'Keep these words out' }).click();
  await unusual.getByRole('button', { name: 'Keep 1 word out' }).click();
  await expect(unusual).toContainText('Nothing here needs an answer');
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByRole('menuitem', { name: 'Undo' }).click();
  await unusual.getByRole('button', { name: 'They belong to the language' }).click();
  await expect(unusual).toContainText('Nothing here needs an answer');
  // The answer stays with the project.
  await reloadWhenSaved(page);
  await expect(unusual).toContainText('Nothing here needs an answer');
});

test('words are kept out at once, and out of the project they are in', async ({ page }) => {
  await holdable(page);
  await openExample(page);
  const other = page.url();
  await lettersOf(page, 'oss', OSSETIAN);
  const mine = page.url();
  const unusual = section(page, 'Unusual letters');
  await unusual.getByRole('button', { name: 'Keep these words out' }).click();
  const title = page.locator('.workspace-title');
  await whileBusy(page, () => unusual.getByRole('button', { name: 'Keep 1 word out' }).click(), async () => {
    await expect(unusual).toContainText('Nothing here needs an answer');
    await page.goto(other);
    await expect(title).toHaveText('Talori (example)');
  });
  await expect(page.locator('.ask-word')).toBeVisible();
  await page.getByRole('button', { name: 'Menu' }).click();
  await expect(page.getByRole('menuitem', { name: 'Undo' })).toBeDisabled();
  await page.keyboard.press('Escape');
  await page.goto(mine);
  await expect(unusual).toContainText('Nothing here needs an answer');
});

test('letters whose words were kept out are asked about again when there are new words with them', async ({ page }) => {
  await lettersOf(page, 'oss', OSSETIAN);
  const unusual = section(page, 'Unusual letters');
  const keepOut = async () => {
    await unusual.getByRole('button', { name: 'Keep these words out' }).click();
    await unusual.getByRole('button', { name: 'Keep 1 word out' }).click();
    await expect(unusual).toContainText('Nothing here needs an answer');
  };
  await keepOut();
  await page.getByRole('link', { name: 'Texts', exact: true }).click();
  await page.getByRole('button', { name: 'Paste text' }).click();
  await page.getByRole('dialog').getByLabel('The text').fill('Уый Goggle зоны.');
  await page.getByRole('button', { name: 'Add this text' }).click();
  await page.getByRole('link', { name: 'Letters', exact: true }).click();
  await expect(unusual).toContainText('2 words have Latin letters');
  await keepOut();
  await page.keyboard.press('ControlOrMeta+z');
  await unusual.getByRole('button', { name: 'Keep these words out' }).click();
  await expect(unusual).toContainText('1 word with it has no answer yet.');
  await expect(unusual).toContainText('1 more has an answer already and keeps it.');
});

test('a word that is kept out takes all its rare letters along, and leaves the others alone', async ({ page }) => {
  // Among so many words, a letter that is only in one of them is pointed out.
  const usual = [...'bdgkmnt'].flatMap((a) => [...'aeiou'].flatMap((b) => [...'bdgkmnt'].map((c) => `${a}${b}${c}${b}`)));
  await holdable(page);
  await lettersOf(page, 'yor', `${usual.join(' ')} Vancouver qan`);
  const rows = section(page, 'Unusual letters').locator('.odd-letter');
  const [city, other] = [rows.filter({ hasText: 'Vancouver' }), rows.filter({ hasText: 'qan' })];
  await expect(city).toHaveCount(3);
  await other.getByRole('button', { name: 'It was meant to be another letter' }).click();
  await other.getByLabel('It should be').fill('k');
  const keepOut = async () => {
    await city.first().getByRole('button', { name: 'Keep these words out' }).click();
    await whileBusy(page, () => city.first().getByRole('button', { name: 'Keep 1 word out' }).click(), async () => {
      await expect(city).toHaveCount(0);
      await expect(other.getByLabel('It should be')).toHaveValue('k');
    });
    await expect(rows).toHaveCount(1);
  };
  await keepOut();
  // The button does it again after it was taken back.
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByRole('menuitem', { name: 'Undo' }).click();
  await expect(city).toHaveCount(3);
  await keepOut();
  await expect(other.getByLabel('It should be')).toHaveValue('k');
});

test('words are kept out only as they are spelled now', async ({ page }) => {
  await holdable(page);
  await lettersOf(page, 'yor', "Ilé wa dára. Об'єкт náà tóbi.");
  const unusual = section(page, 'Unusual letters');
  await unusual.getByRole('button', { name: 'Keep these words out' }).click();
  const keepOut = unusual.getByRole('button', { name: 'Keep 1 word out' });
  await expect(keepOut).toBeEnabled();
  await page.getByRole('combobox', { name: 'Write it in the dictionary as' }).selectOption('ʼ');
  const change = page.getByRole('button', { name: 'Change 1 place' });
  await expect(change).toBeVisible();
  // How the word is spelled then, nobody knows before the letters are counted again.
  await whileBusy(page, () => change.click(), () => expect(keepOut).toBeDisabled());
  await keepOut.click();
  await expect(unusual).toContainText('Nothing here needs an answer');
  await page.getByRole('link', { name: 'Words', exact: true }).click();
  await page.getByRole('button', { name: 'All words' }).click();
  await page.getByLabel('Show', { exact: true }).selectOption('no');
  await expect(page.locator('.word-row-word')).toHaveText(['обʼєкт']);
});

test('a letter that was meant to be another is replaced after a preview', async ({ page }) => {
  // The turned e of another alphabet, typed for want of ẹ.
  await lettersOf(page, 'yor', 'Ǝni kan ní ǝbùn. Àwọn ọmọ ní ǝbùn náà.');
  await expect(thePage(page)).toContainText('ǝbùn');
  await page.locator('.alphabet').getByRole('button', { name: 'ǝ, 3 times' }).click();
  const detail = page.locator('.letter-detail');
  await expect(detail).toContainText('3 times. Different words with it: 2.');
  await detail.getByRole('button', { name: 'It was meant to be another letter' }).click();
  await detail.getByLabel('It should be').fill('ẹ');
  await detail.getByRole('button', { name: 'Show what changes' }).click();
  await expect(detail).toContainText('3 places in your texts would be read differently');
  await expect(detail).toContainText('ǝbùn becomes ẹbùn');
  // Nothing has happened yet.
  await expect(thePage(page)).toContainText('ǝbùn');
  await detail.getByRole('button', { name: 'Change 3 places' }).click();
  await expect(thePage(page)).toContainText('Ẹni kan ní ẹbùn. Àwọn ọmọ ní ẹbùn náà.');

  const replace = setting(page, 'Read one thing as another');
  await expect(replace).toContainText('ǝ is read as ẹ');
  await replace.getByRole('button', { name: 'Stop this: ǝ' }).click();
  await replace.getByRole('button', { name: /^Change \d+ places$/ }).click();
  await expect(thePage(page)).toContainText('ǝbùn');
});

test('of two settings that are looked at together, the second does not take back the first', async ({ page }) => {
  await lettersOf(page, 'cat', "La col·lecció d'or. L'home és intel·ligent.");
  const dot = setting(page, 'Signs inside words').getByLabel('Sign: middle dot');
  const apostrophe = setting(page, 'Apostrophe').getByLabel('Write it in the dictionary as');
  await dot.selectOption('ends');
  await apostrophe.selectOption('ʼ');
  const change = page.getByRole('button', { name: /^Change \d+ places?$/ });
  await expect(change).toHaveCount(2);
  await change.last().click();
  await expect(change).toHaveCount(1);
  await change.click();
  await expect(change).toHaveCount(0);
  await expect(dot).toHaveValue('ends');
  await expect(apostrophe).toHaveValue('ʼ');
});

test('answers follow a word to its new spelling', async ({ page }) => {
  await lettersOf(page, 'hau', "ƴa'ƴa sun zo. Ƴa’ƴa sun tafi.");
  await expect(setting(page, 'Apostrophe')).toContainText('curly apostrophe: 1 time');
  await page.getByRole('link', { name: 'Texts', exact: true }).click();
  await page.getByRole('button', { name: 'Use a list of words' }).click();
  const dialog = page.getByRole('dialog');
  const chooser = page.waitForEvent('filechooser');
  await dialog.getByRole('button', { name: 'Choose files' }).click();
  await (await chooser).setFiles([file('list.txt', "ƴa'ƴa\nsun\n")]);
  await dialog.getByRole('button', { name: 'Accept 2 words' }).click();
  await expect(thePage(page)).toContainText('2 of 6 words still underlined');

  await page.getByRole('link', { name: 'Letters', exact: true }).click();
  const apostrophe = setting(page, 'Apostrophe');
  await apostrophe.getByLabel('Write it in the dictionary as').selectOption('ʼ');
  await expect(apostrophe).toContainText("ƴa'ƴa becomes ƴaʼƴa");
  await expect(apostrophe).toContainText('1 answer you have given moves to the new spelling');
  await apostrophe.getByRole('button', { name: /^Change \d places$/ }).click();
  await expect(apostrophe.getByLabel('Write it in the dictionary as')).toHaveValue('ʼ');
  await expect(thePage(page)).toContainText('2 of 6 words still underlined');
});

test('a sign can become part of the words', async ({ page }) => {
  await lettersOf(page, 'cat', 'La col·lecció és intel·ligent. Una col·lecció gran.');
  const signs = setting(page, 'Signs inside words');
  const dot = signs.getByLabel('Sign: middle dot');
  const before = await dot.inputValue();
  await dot.selectOption(before === 'ends' ? 'inside' : 'ends');
  await expect(signs).toContainText('3 places in your texts would be read differently');
  await signs.getByRole('button', { name: 'Cancel' }).click();
  await expect(dot).toHaveValue(before);
});

test('marks that are only a help can be left out', async ({ page }) => {
  await lettersOf(page, 'heb', 'שָׁלוֹם שלום יֶלֶד ילד');
  const marks = setting(page, 'Marks that are not part of the spelling');
  await expect(marks).toBeVisible();
  // The points themselves cannot be seen without something under them.
  await expect(marks.locator('.glyph').first()).toContainText('◌');
});

test('the example has nothing to complain about, and every letter shows its words', async ({ page }) => {
  await openExample(page);
  await page.getByRole('link', { name: 'Letters', exact: true }).click();
  await expect(page.getByRole('heading', { name: /letters in your texts/ })).toBeVisible();
  const letters = page.locator('.alphabet button');
  await letters.first().focus();
  await page.keyboard.press('Enter');
  await expect(letters.first()).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.letter-detail mark').first()).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page.locator('.letter-detail')).toHaveCount(0);
});

for (const width of [320, 390]) {
  test(`nothing sticks out at ${width} pixels`, async ({ page }) => {
    await page.setViewportSize({ width, height: 700 });
    await lettersOf(page, 'oss', OSSETIAN);
    await page.locator('.alphabet button').first().click();
    await page.locator('.letter-detail').getByRole('button').click();
    await page.locator('.letter-detail').getByLabel('It should be').fill('ӕӕӕӕӕӕӕӕӕӕ');
    await page.locator('.letter-detail').getByRole('button', { name: 'Show what changes' }).click();
    await expect(page.locator('.effect')).toBeVisible();
    await expectNoSidewaysScroll(page);
  });
}
