import type { Page } from '@playwright/test';
import { createProject, defaultLanguage, newSource } from '@spellseed/core';
import { expect, expectNoSidewaysScroll, failNext, holdable, makeProject, openExample, openProject, test, whileBusy } from './support.ts';
import { archive, YORUBA } from './troubled-dictionaries.ts';

const ARTICLE = 'Gbogbo ènìyàn ni a bí ní òmìnira; iyì àti ẹ̀tọ́ kọ̀ọ̀kan sì dọ́gba. Wọ́n ní ẹ̀bùn ti làákàyè àti ti ẹ̀rí ọkàn.';
const MORE = 'Ó sì yẹ kí wọ́n ó máa hùwà sí ara wọn gẹ́gẹ́ bí ọmọ ìyá. Gbogbo ènìyàn ló ní ànfàní sí gbogbo ẹ̀tọ́.';

/** 60 different words, one in each line. */
const LIST = Array.from({ length: 60 }, (_, index) => `ọ${'bdfgjklmnprst'[index % 13]}${'aeiou'[index % 5]}${'bdfgk'[index % 5]}${'ọẹaiu'[(index / 13) | 0]}`).join('\n');

const file = (name: string, content: string | Buffer) => ({ name, mimeType: 'application/octet-stream', buffer: Buffer.from(content) });
const thePage = (page: Page) => page.getByRole('complementary', { name: 'The page' });
const texts = (page: Page) => page.locator('.text-row');
/** Without the longest it can become, whose room is kept. */
const howMuch = (page: Page) => page.locator('.how-much-count > :not([data-hidden])');

/** Hands files to the button for them, without the window of the system. */
async function choose(page: Page, files: { name: string; mimeType: string; buffer: Buffer }[], button = /^(Choose|Add) files$/): Promise<void> {
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: button }).last().click();
  await (await chooser).setFiles(files);
}

async function undoFromMenu(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByRole('menuitem', { name: 'Undo' }).click();
}

test('several files come in together, and a bad one does not stop the others', async ({ page }) => {
  await makeProject(page, 'yor', 'Yorùbá');
  await choose(page, [
    file('òfin.txt', ARTICLE),
    file('scan.pdf', '%PDF-1.7 nothing to read'),
    file('ìwé.txt', MORE),
    file('letter.doc', 'old'),
    file('numbers.txt', '1 2 3'),
  ]);
  await expect(texts(page)).toHaveCount(2);
  const problems = page.getByRole('alert');
  await expect(problems).toContainText('3 files could not be read');
  await expect(problems.getByRole('listitem').filter({ hasText: 'scan.pdf' })).toContainText('copy the text and paste it');
  await expect(problems.getByRole('listitem').filter({ hasText: 'letter.doc' })).toContainText('save it as .docx');
  await expect(problems.getByRole('listitem').filter({ hasText: 'numbers.txt' })).toContainText('no words');
  await expect(texts(page).first()).toContainText('22 words');
  // The page at the side is there at once.
  await expect(thePage(page).locator('.page-word').first()).toHaveText('Gbogbo');

  // The same text again is not a second text.
  await choose(page, [file('copy of it.txt', ARTICLE)]);
  await expect(page.getByText('was not added again')).toBeVisible();
  await expect(texts(page)).toHaveCount(2);

  await undoFromMenu(page);
  await expect(texts(page)).toHaveCount(0);
  await expect(page.getByText('No texts yet')).toBeVisible();
});

test('pasted text needs no title', async ({ page }) => {
  await makeProject(page, 'yor', 'Yorùbá');
  await page.getByRole('button', { name: 'Paste text' }).click();
  const dialog = page.getByRole('dialog');
  const box = dialog.getByLabel('The text');
  await expect(box).toBeFocused();
  await expect(box).toHaveAttribute('lang', 'yo');
  await dialog.getByRole('button', { name: 'Add this text' }).click();
  await expect(dialog.getByText('There are no words in this')).toBeVisible();
  await box.fill(`Òwe\n${ARTICLE}`);
  await dialog.getByRole('button', { name: 'Add this text' }).click();
  await expect(texts(page).getByRole('heading', { name: 'Òwe' })).toBeVisible();
});

test('pasted text is taken at once, however busy the worker is', async ({ page }) => {
  await holdable(page);
  await makeProject(page, 'yor', 'Yorùbá');
  const dialog = page.getByRole('dialog', { name: 'Paste text' });
  const type = async (text: string) => {
    await page.getByRole('button', { name: 'Paste text' }).click();
    await dialog.getByLabel('The text').fill(text);
  };
  await whileBusy(page, async () => {
    await type(ARTICLE);
    await dialog.getByRole('button', { name: 'Add this text' }).click();
    await expect(dialog).toBeHidden();
  }, () => type(MORE));
  // The answers about the first one do not close the window for the second.
  await expect(howMuch(page)).toHaveText('22 words of text, 19 different ones');
  await expect(dialog.getByLabel('The text')).toHaveValue(MORE);
});

test('files dropped anywhere are taken', async ({ page }) => {
  await makeProject(page, 'yor', 'Yorùbá');
  const transfer = await page.evaluateHandle((text) => {
    const data = new DataTransfer();
    data.items.add(new File([text], 'ìwé.txt'));
    return data;
  }, MORE);
  const heading = page.getByRole('heading', { level: 1 });
  await heading.dispatchEvent('dragover', { dataTransfer: transfer });
  await expect(page.getByText('Let go to add the files')).toBeVisible();
  await heading.dispatchEvent('drop', { dataTransfer: transfer });
  await expect(texts(page)).toHaveCount(1);
  await expect(page.getByText('Let go to add the files')).toBeHidden();
});

test('a file dropped on the box for files comes in once', async ({ page }) => {
  await makeProject(page, 'yor', 'Yorùbá');
  const transfer = await page.evaluateHandle((text) => {
    const data = new DataTransfer();
    data.items.add(new File([text], 'ìwé.txt'));
    return data;
  }, MORE);
  await page.locator('.file-drop').dispatchEvent('drop', { dataTransfer: transfer });
  await expect(texts(page)).toHaveCount(1);
  await expect(page.getByText('was not added again')).toHaveCount(0);
});

test('an old file is read the way somebody recognises it', async ({ page }) => {
  await makeProject(page, 'ces', 'čeština');
  // "Příliš žluťoučký kůň úpěl ďábelské ódy" in windows-1250.
  const old = (more: string) =>
    Buffer.concat([
      Buffer.from([0x50, 0xf8, 0xed, 0x6c, 0x69, 0x9a, 0x20, 0x9e, 0x6c, 0x75, 0x9d, 0x6f, 0x75, 0xe8, 0x6b, 0xfd, 0x20, 0x6b, 0xf9, 0xf2, 0x20, 0xfa, 0x70, 0xec, 0x6c, 0x20, 0xef, 0xe1, 0x62, 0x65, 0x6c, 0x73, 0x6b, 0xe9, 0x20, 0xf3, 0x64, 0x79]),
      Buffer.from(` ${more}\n`),
    ]);
  await choose(page, [file('a.txt', old('jedna')), file('b.txt', old('dva')), file('c.txt', old('tri'))]);
  const question = page.getByRole('region', { name: 'An old file' });
  await expect(question.getByRole('heading')).toContainText('a.txt');
  await expect(question.getByLabel('Use the same for the 2 other files too')).toBeChecked();
  const samples = question.locator('.encoding-sample');
  expect(await samples.count()).toBeGreaterThan(3);
  await samples.filter({ hasText: 'Příliš žluťoučký kůň' }).first().click();
  await expect(texts(page)).toHaveCount(3);
  await expect(question).toHaveCount(0);
  await expect(thePage(page)).toContainText('Příliš');
});

test('none of the readings is right', async ({ page }) => {
  await makeProject(page, 'ces', 'čeština');
  await choose(page, [file('a.txt', Buffer.from([0x50, 0xf8, 0xed, 0x6c, 0x69, 0x9a, 0x20, 0x9e, 0x6c, 0x75, 0x0a]))]);
  await page.getByRole('button', { name: 'None of these is right' }).click();
  await expect(page.getByRole('region', { name: 'An old file' })).toHaveCount(0);
  await expect(page.getByText('No texts yet')).toBeVisible();
});

test('a double click answers for one old file, not for the next one too', async ({ page }) => {
  await makeProject(page, 'ces', 'čeština');
  const old = Buffer.from([0x50, 0xf8, 0xed, 0x6c, 0x69, 0x9a, 0x20, 0x9e, 0x6c, 0x75, 0x0a]);
  await choose(page, [file('a.txt', old), file('b.txt', Buffer.concat([old, old]))]);
  const question = page.getByRole('region', { name: 'An old file' });
  await question.getByRole('checkbox').uncheck();
  await question.locator('.encoding-sample').first().dblclick({ delay: 60 });
  await expect(texts(page)).toHaveCount(1);
  await expect(question.getByRole('heading')).toContainText('b.txt');
});

test('a list of words becomes answers after a look at it', async ({ page }) => {
  await makeProject(page, 'yor', 'Yorùbá');
  await choose(page, [file('òfin.txt', ARTICLE)]);
  await expect(thePage(page)).toContainText('22 of 22 words still underlined');

  await page.getByRole('button', { name: 'Use a list of words' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('as if you had said yes');
  const chooser = page.waitForEvent('filechooser');
  await dialog.getByRole('button', { name: 'Choose files' }).click();
  await (await chooser).setFiles([file('Atúmọ̀.txt', 'gbogbo\nènìyàn\ntwo words\niyì/àti\nòkúta\ngbogbo\n')]);
  await expect(dialog).toContainText('3 new words');
  await expect(dialog).toContainText('2 of them are in your texts');
  await expect(dialog).toContainText('1 line holds more than one word');
  await expect(dialog).toContainText('iyì/àti');
  // Nothing has happened yet.
  await expect(thePage(page)).toContainText('22 of 22');
  await dialog.getByRole('button', { name: 'Accept 3 words' }).click();
  await expect(thePage(page)).toContainText('20 of 22 words still underlined');
  await undoFromMenu(page);
  await expect(thePage(page)).toContainText('22 of 22');
});

test('a file that is a list and not a text says so', async ({ page }) => {
  await makeProject(page, 'yor', 'Yorùbá');
  await choose(page, [file('atoka.txt', LIST)]);
  await expect(page.getByText('looks like a list of words')).toBeVisible();
  await page.getByRole('button', { name: 'Open it as a list of words' }).click();
  await page.getByRole('dialog').getByRole('button', { name: /^Accept \d+ words$/ }).click();
  // It was both, and is now only the list.
  await expect(texts(page)).toHaveCount(0);
});

test('a list that takes the place of a text takes its words along, also when another text is missing', async ({ page }) => {
  const language = defaultLanguage('yo');
  const letter = { ...newSource({ title: 'Lẹ́tà', text: 'ọmọ náà' }, language), shareText: false };
  await openProject(page, { ...createProject(language, { title: 'Ìwé' }), sources: [letter] }, 'texts');
  await choose(page, [file('àtòkọ.txt', LIST)]);
  await expect(howMuch(page)).toContainText('62 words of text');
  const dialog = page.getByRole('dialog');
  const accept = dialog.getByRole('button', { name: 'Accept 60 words' });
  await page.getByRole('button', { name: 'Open it as a list of words' }).click();
  // The words that came with the project have to be counted again for this.
  await failNext(page, 'sharedCountsWithout');
  await accept.click();
  await expect(dialog.getByRole('alert')).toContainText('Something went wrong in the program: out of memory');
  await accept.click();
  await expect(howMuch(page)).toContainText(/^2 words of text/);
  await expect(dialog).toHaveCount(0);
});

test('a list that is cancelled while it takes the place of a text changes nothing', async ({ page }) => {
  await holdable(page);
  const language = defaultLanguage('yo');
  const letter = { ...newSource({ title: 'Lẹ́tà', text: 'ọmọ náà' }, language), shareText: false };
  await openProject(page, { ...createProject(language, { title: 'Ìwé' }), sources: [letter] }, 'texts');
  await choose(page, [file('àtòkọ.txt', LIST)]);
  await page.getByRole('button', { name: 'Open it as a list of words' }).click();
  const dialog = page.getByRole('dialog');
  const accept = dialog.getByRole('button', { name: 'Accept 60 words' });
  await expect(accept).toBeVisible();
  await whileBusy(page, () => accept.click(), async () => {
    await expect(accept).toBeDisabled();
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(dialog).toHaveCount(0);
  });
  // Another question, so that the answer to the first one has come for sure.
  await page.getByRole('link', { name: 'Letters', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Unusual letters' })).toBeVisible();
  await expect(thePage(page)).toContainText('60 of 60 words still underlined');
  await page.getByRole('link', { name: 'Texts', exact: true }).click();
  await expect(texts(page)).toHaveCount(2);
});

test('details, and a text that stays private', async ({ page }) => {
  await makeProject(page, 'yor', 'Yorùbá');
  await choose(page, [file('òfin.txt', ARTICLE), file('ìwé.txt', MORE)]);
  await page.getByRole('button', { name: 'Edit details of “òfin”' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Written by').fill('Ìgbìmọ̀ Àgbáyé');
  await dialog.getByRole('textbox', { name: 'Licence' }).fill('public domain');
  await dialog.getByLabel('Note the same for the other text that has nothing yet').check();
  const keepOut = dialog.getByLabel('Keep this text out of shared files');
  await keepOut.check();
  await expect(dialog).toContainText('Its single words and how often they occur are');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(texts(page).nth(0)).toContainText('By Ìgbìmọ̀ Àgbáyé');
  await expect(texts(page).nth(0)).toContainText('Kept out of saved and shared files');
  await expect(texts(page).nth(1)).toContainText('Licence: public domain');
  await expect(texts(page).nth(1)).not.toContainText('Kept out');

  await page.getByRole('button', { name: 'Remove “ìwé”' }).click();
  await expect(texts(page)).toHaveCount(1);
  await page.locator('.toast').getByRole('button', { name: 'Undo' }).click();
  await expect(texts(page)).toHaveCount(2);
});

test('a button for undo takes back its own step and no other', async ({ page }) => {
  await makeProject(page, 'yor', 'Yorùbá');
  await choose(page, [file('òfin.txt', ARTICLE), file('ìwé.txt', MORE)]);
  for (const title of ['òfin', 'ìwé']) await page.getByRole('button', { name: `Remove “${title}”` }).click();
  await expect(texts(page)).toHaveCount(0);
  const undoOf = (title: string) => page.locator('.toast').filter({ hasText: title }).getByRole('button', { name: 'Undo' });
  await undoOf('òfin').click();
  await expect(page.getByText('Other steps came after this one.')).toBeVisible();
  await expect(texts(page)).toHaveCount(0);
  await undoFromMenu(page);
  await expect(texts(page).getByRole('heading')).toHaveText(['ìwé']);
  await undoFromMenu(page);
  await expect(texts(page)).toHaveCount(2);
});

test('an offer to undo goes with its step, and with its project', async ({ page }) => {
  await makeProject(page, 'yor', 'Yorùbá');
  await choose(page, [file('òfin.txt', ARTICLE)]);
  const offer = page.locator('.toast').getByRole('button', { name: 'Undo' });
  const remove = page.getByRole('button', { name: 'Remove “òfin”' });
  await remove.click();
  await expect(offer).toBeVisible();
  await page.keyboard.press('ControlOrMeta+z');
  await expect(texts(page)).toHaveCount(1);
  await expect(offer).toHaveCount(0);
  await remove.click();
  await expect(offer).toBeVisible();
  await page.getByRole('link', { name: 'Spellseed, all projects' }).click();
  await expect(page.locator('.opening')).toBeVisible();
  await expect(offer).toHaveCount(0);
});

const YORUBA_LINES = Array.from({ length: 12 }, () => `${ARTICLE} ${MORE}`).join('\n');
const ENGLISH = 'All human beings are born free and equal in dignity and rights. They are endowed with reason and conscience and should act towards one another in a spirit of brotherhood.';

test('foreign lines can be seen, left out and counted again', async ({ page }) => {
  await makeProject(page, 'yor', 'Yorùbá');
  await choose(page, [file('mix.txt', `${YORUBA_LINES}\n${ENGLISH}\n${ENGLISH.toUpperCase()}\n`)]);
  const row = texts(page).first();
  await expect(row).toContainText('look like English');
  const words = async () => Number((await row.locator('.text-row-count').innerText()).replace(/\D/g, ''));
  const before = await words();
  await row.getByRole('button', { name: 'Show the lines' }).last().click();
  await expect(row.locator('.lines')).toContainText('born free and equal');
  // One of them stays.
  await row.locator('.lines').getByRole('checkbox').first().uncheck();
  await row.locator('.lines ~ *').getByRole('button', { name: 'Leave out 1 line' }).click();
  await expect(row).toContainText('1 line is left out.');
  await expect.poll(words).toBeLessThan(before);
  await row.getByRole('button', { name: 'Count again' }).click();
  await expect.poll(words).toBe(before);
});

test('lines that repeat are counted once, or every time', async ({ page }) => {
  await makeProject(page, 'yor', 'Yorùbá');
  const pages = Array.from({ length: 8 }, (_, index) => `Ìwé Ìròyìn Ìbílẹ̀\nOjú ewé ${ARTICLE.split(' ').slice(index).join(' ')}`).join('\n\n');
  await choose(page, [file('iwe.txt', pages)]);
  const row = texts(page).first();
  await expect(row).toContainText('They are not counted again');
  const count = row.locator('.text-row-count');
  const once = await count.innerText();
  await row.getByRole('button', { name: 'Count repeated lines every time' }).click();
  await expect(row).toContainText('Their words count each time');
  await expect(count).not.toHaveText(once);
  await row.getByRole('button', { name: 'It is fine like this' }).click();
  await expect(row.locator('.text-note')).toHaveCount(0);
  await page.getByRole('button', { name: 'Show 1 hidden note' }).click();
  await expect(row.locator('.text-note')).toHaveCount(1);
});

test('a language without spaces is told the truth', async ({ page }) => {
  await makeProject(page, 'tha', 'ไทย');
  await expect(page.getByText('This will not work well for this language')).toBeVisible();
});

test('says how much text there is and what is missing', async ({ page }) => {
  await makeProject(page, 'yor', 'Yorùbá');
  await choose(page, [file('òfin.txt', ARTICLE)]);
  await expect(page.getByRole('heading', { name: '22 words of text, 19 different ones' })).toBeVisible();
  const lines = page.locator('.how-much .reading > :not([data-hidden])');
  await expect(lines).toHaveText([/^The dictionary knows 0% /, /^4,978 more words and Spellseed can measure/]);
  await openExample(page);
  await page.getByRole('link', { name: 'Texts' }).click();
  await expect(lines).toHaveText([/^The dictionary knows \d+(\.\d)?% /, /^\d+\.\d% of the text is words that appear in only one of your texts/]);
});

for (const width of [320, 390]) {
  test(`nothing sticks out at ${width} pixels`, async ({ page }) => {
    await page.setViewportSize({ width, height: 700 });
    await makeProject(page, 'yor', 'Yorùbá');
    await choose(page, [file('a-file-with-a-very-long-name-that-has-no-spaces-in-it-and-goes-on-and-on.pdf', '%PDF'), file(`${'ẹ̀tọ́'.repeat(20)}.txt`, `${YORUBA_LINES}\n${ENGLISH}\n${ENGLISH.toUpperCase()}`)]);
    await expect(texts(page)).toHaveCount(1);
    await expectNoSidewaysScroll(page);
    await page.getByRole('button', { name: 'Show the lines' }).last().click();
    await expectNoSidewaysScroll(page);
    await page.getByRole('button', { name: /^Edit details/ }).click();
    await expectNoSidewaysScroll(page);
  });
}

test('a dictionary among the texts is led to where it can be opened', async ({ page }) => {
  await makeProject(page, 'yor', 'Yorùbá');
  await choose(page, [archive('old.oxt', { 'yo.aff': YORUBA.aff, 'yo.dic': YORUBA.dic })]);
  const news = page.locator('.notice-problem, .notice').filter({ hasText: 'old.oxt' });
  await expect(news).toContainText('To use its words here, unpack it and choose the .dic file under “Use a list of words”.');
  await news.getByRole('button', { name: 'Open it there' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Repair “old.oxt”');
});

test('a text that came without its words says that they are still counted when it goes', async ({ page }) => {
  const language = defaultLanguage('yo');
  const kept = (title: string, text: string) => ({ ...newSource({ title, text }, language), shareText: false });
  const project = { ...createProject(language, { title: 'Ìwé' }), sources: [kept('Lẹ́tà', 'ọmọ náà'), kept('Ìtàn', 'ilé wa'), newSource({ title: 'Òfin', text: 'òfin dára' }, language)] };
  await openProject(page, project, 'texts');
  await expect(thePage(page)).toContainText('of 2 words');
  const remove = (title: string) => page.getByRole('button', { name: `Remove “${title}”` }).click();
  await expect(howMuch(page)).toContainText('6 words of text');
  // The text at hand takes its words along.
  await remove('Òfin');
  await expect(howMuch(page)).toContainText('4 words of text');
  await undoFromMenu(page);
  await expect(howMuch(page)).toContainText('6 words of text');
  await remove('Lẹ́tà');
  await expect(page.locator('.toast').last()).toContainText('Its words are still counted');
  await expect(howMuch(page)).toContainText('6 words of text');
});
