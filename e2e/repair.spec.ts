import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { readZip } from '@spellseed/core';
import { expect, switchLanguage, test } from './support.ts';
import { archive, chooseDictionary, CZECH, loose, openDictionary, UYGHUR, YORUBA, YORUBA_TEXT } from './troubled-dictionaries.ts';

const main = (page: Page) => page.getByRole('main');
const box = (page: Page) => page.getByRole('textbox', { name: 'A text to try the dictionary on' });
const underlined = (page: Page) => page.locator('.try-copy .squiggle:not([data-known])');
const effect = (page: Page) => page.locator('.repair-effect > :not([data-hidden])');

async function save(page: Page, name: string): Promise<Buffer> {
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: `Save “${name}”` }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe(name);
  return readFile(await file.path());
}

test('puts a dictionary right, shows what it brings, and changes nothing else in the files', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('link', { name: 'Repair a dictionary' }).first().click();
  await openDictionary(page, loose('yo', YORUBA));
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Repair “yo”');
  await expect(main(page)).toContainText('Language: Yoruba');
  await expect(main(page).getByText('So far you have changed nothing.')).toBeVisible();
  await expect(page.getByRole('heading', { level: 3 })).toHaveText(['This costs words', 'Very likely mistakes', 'Good to know']);
  await expect(main(page)).toContainText('yo.aff, line 8 SFX A announces 2, but 3 follow');
  const [, before] = /accepts (\d+)\./.exec((await effect(page).textContent())!)!;

  await box(page).fill(YORUBA_TEXT);
  await expect(underlined(page).filter({ hasText: 'Ọmọbìnrin' })).toHaveCount(1);
  await page.getByRole('button', { name: /^Put right what is safe \(\d+ kinds of mistakes\)$/ }).click();
  await expect(page.getByRole('heading', { name: 'What gets in its way' })).toBeFocused();
  await expect(effect(page)).toContainText('Before, it accepted');
  const [, after] = /accepts (\d+)\./.exec((await effect(page).textContent())!)!;
  expect(Number(after)).toBeGreaterThan(Number(before));
  await expect(underlined(page).filter({ hasText: 'Ọmọbìnrin' })).toHaveCount(0);
  await expect(main(page)).toContainText('It accepts 3 more of the different words than the dictionary you opened.');

  const aff = (await save(page, 'yo.aff')).toString('utf8').split('\n');
  const old = YORUBA.aff.toString('utf8').split('\n');
  // The number of rules, the length of REP, one line set aside, letters for TRY, and the empty line between two rules.
  expect(aff.filter((line) => !old.includes(line))).toEqual([expect.stringMatching(/^TRY /), '# PFX E 0 oní .', 'REP 2', 'SFX A Y 3']);
  const dic = await save(page, 'yo.dic');
  expect(dic.subarray(0, 3).toString()).toBe('10\n');
  // A letter nobody can read stays the byte it was.
  expect(dic.includes(Buffer.from([0x66, 0xfc, 0x6e]))).toBe(true);
});

test('adds and removes words, says what became of each, and takes every step back', async ({ page }) => {
  await openDictionary(page, loose('yo', YORUBA));
  await box(page).fill(`${YORUBA_TEXT} zzyx`);
  const unknown = page.locator('.repair-words').first();
  await expect(unknown.locator('li').first()).toContainText('2 times');

  await unknown.getByRole('button', { name: 'Leave out zzyx' }).click();
  await expect(unknown.getByText('zzyx')).toHaveCount(0);
  // On to the next word, and to the button that does the same.
  await expect(unknown.getByRole('button', { name: 'Leave out á' })).toBeFocused();
  await page.getByRole('button', { name: 'Show again' }).click();
  await expect(unknown.getByText('zzyx')).toHaveCount(1);
  // Whoever has already gone on is not called back.
  await unknown.getByRole('button', { name: 'Leave out zzyx' }).evaluate((button: HTMLElement) => {
    button.click();
    document.querySelector<HTMLElement>('.repair-edit input')!.focus();
  });
  await expect(unknown.getByText('zzyx')).toHaveCount(0);
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  await expect(page.getByRole('textbox', { name: 'The word' })).toBeFocused();
  await page.getByRole('button', { name: 'Show again' }).click();

  await unknown.getByRole('button', { name: 'Add náà' }).click();
  await expect(unknown.getByRole('button', { name: 'Add sí' })).toBeFocused();
  await expect(underlined(page).filter({ hasText: 'náà' })).toHaveCount(0);
  await expect(main(page).getByRole('heading', { name: '1 word changed' })).toBeVisible();

  const field = page.getByRole('textbox', { name: 'The word' });
  await field.fill('ìyá');
  await page.getByRole('button', { name: 'Remove it from the list' }).click();
  await expect(main(page)).toContainText('ìyá removed');
  await field.fill('two words');
  await field.press('Enter');
  await expect(main(page)).toContainText('One word at a time, without spaces.');
  await field.fill('ọmọ');
  await field.press('Enter');
  await expect(main(page)).toContainText('ọmọ not changed, the dictionary accepts it already');

  const dic = (await save(page, 'yo.dic')).toString('utf8');
  expect(dic).toContain('\nnáà\n');
  expect(dic).not.toContain('ìyá');
  await expect(main(page)).toContainText('“yo.aff” has not changed. Keep the one you have.');

  await page.getByRole('heading', { level: 1 }).click();
  for (let step = 0; step < 3; step++) await page.keyboard.press('ControlOrMeta+z');
  await expect(main(page).getByText('So far you have changed nothing.')).toBeVisible();
  await expect(underlined(page).filter({ hasText: 'náà' })).toHaveCount(2);
});

test('keeps everything else in an add-on and takes its signature out', async ({ page }) => {
  const manifest = JSON.stringify({ name: 'Yoruba', dictionaries: { yo: 'dictionaries/index.dic' } });
  await openDictionary(page, archive('yo.xpi', {
    'manifest.json': manifest, 'dictionaries/index.aff': YORUBA.aff, 'dictionaries/index.dic': YORUBA.dic, 'LICENSE': 'MIT', 'META-INF/mozilla.rsa': 'x',
  }));
  await expect(main(page)).toContainText('Language: Yoruba');
  await page.getByRole('button', { name: 'Leave the repetition out' }).click();
  await expect(main(page)).toContainText('Mozilla signs add-ons');
  const files = readZip(await save(page, 'yo.xpi'));
  expect([...files.keys()].sort()).toEqual(['LICENSE', 'dictionaries/index.aff', 'dictionaries/index.dic', 'manifest.json']);
  expect(Buffer.from(files.get('manifest.json')!).toString()).toBe(manifest);
  expect(Buffer.from(files.get('dictionaries/index.aff')!).equals(YORUBA.aff)).toBe(true);
});

test('asks which dictionary is meant, and works from right to left', async ({ page }) => {
  await chooseDictionary(page, archive('two.oxt', { 'yo.aff': YORUBA.aff, 'yo.dic': YORUBA.dic, 'ug.aff': UYGHUR.aff, 'ug.dic': UYGHUR.dic }));
  await page.getByRole('button', { name: 'Open ug' }).click();
  await expect(effect(page)).toContainText('It accepts 0.');
  await page.getByRole('button', { name: /^Put right what is safe/ }).click();
  await expect(effect(page)).toContainText('Before, it accepted 0. Now it accepts 5.');
  // Correcting the way letters are stored brought another mistake to light. It is gone as well.
  await expect(main(page)).toContainText('Everything that was in its way is put right.');
  await box(page).fill('بالالار مەكتەپ');
  await expect(box(page)).toHaveCSS('direction', 'rtl');
  await expect(main(page)).toContainText('It knows every word in this text');
});

test('waits for the other half, and says what is wrong with a file', async ({ page }) => {
  const [aff, dic] = loose('yo', YORUBA);
  await chooseDictionary(page, aff!);
  await expect(page.getByRole('alert')).toContainText('One half is missing: the word list.');
  await expect(page.getByRole('alert')).toContainText('“yo.aff” is here already.');
  await chooseDictionary(page, archive('empty.zip', { 'readme.txt': 'x' }));
  await expect(page.getByRole('alert')).toContainText('There is no spelling dictionary in it.');
  await chooseDictionary(page, aff!);
  await chooseDictionary(page, dic!);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Repair “yo”');
});

test('takes a text from a file, in an old encoding too, and a very long one', async ({ page }) => {
  await openDictionary(page, loose('yo', YORUBA));
  const choose = async (name: string, buffer: Buffer) => {
    const chooser = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: 'Take a text from a file' }).click();
    await (await chooser).setFiles({ name, mimeType: 'text/plain', buffer });
  };
  await choose('old.txt', Buffer.from('caf\u00e9 d\u00e9j\u00e0 vu, l\u00e0-bas', 'latin1'));
  await page.locator('.encoding-sample', { hasText: 'café déjà' }).first().click();
  await expect(box(page)).toHaveValue(/^café déjà vu/);
  // Whoever goes on typing until it is there does not bring back the box.
  await box(page).evaluate((element: HTMLTextAreaElement) => {
    const timer = setInterval(() => {
      if (!element.isConnected) return clearInterval(timer);
      element.value += 'a';
      element.dispatchEvent(new Event('input', { bubbles: true }));
    }, 20);
  });
  await choose('long.txt', Buffer.from('ọmọ ilé '.repeat(20_000)));
  await expect(main(page)).toContainText('“long.txt” is too long to be shown here.');
  await expect(main(page)).toContainText('40,000 words of text, 2 different ones');
  await page.getByRole('button', { name: 'Take it away' }).click();
  await expect(box(page)).toHaveValue('');
});

test('loses nothing on the way: another page, another language, another dictionary', async ({ page }) => {
  await openDictionary(page, loose('yo', YORUBA));
  await box(page).fill(YORUBA_TEXT);
  await page.getByRole('button', { name: 'Add náà' }).click();
  await expect(page.getByRole('button', { name: 'Save “yo.dic”' })).toBeVisible();
  await page.goto('./#/');
  await page.goto('./#/repair');
  await expect(page.getByRole('button', { name: 'Save “yo.dic”' })).toBeVisible();
  await expect(box(page)).toHaveValue(YORUBA_TEXT);
  // In the middle of a word, too.
  await box(page).press('End');
  await page.keyboard.type(' Ọmọd');
  await page.evaluate(() => history.back());
  await expect(box(page)).toHaveCount(0);
  await page.evaluate(() => history.forward());
  await expect(box(page)).toHaveValue(`${YORUBA_TEXT} Ọmọd`);
  await box(page).fill(YORUBA_TEXT);
  await switchLanguage(page, 'fr');
  await expect(page.getByRole('textbox', { name: 'Un texte pour essayer le dictionnaire' })).toHaveValue(YORUBA_TEXT);
  await switchLanguage(page, 'en');
  await page.getByRole('button', { name: 'Open another dictionary' }).click();
  await expect(page.getByRole('dialog')).toContainText('lost');
  await page.getByRole('dialog').getByRole('button', { name: 'Do not save it' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Repair a dictionary');
});

test('the language can be corrected', async ({ page }) => {
  await openDictionary(page, loose('index', YORUBA));
  await expect(main(page)).toContainText('Language: not known');
  await page.getByRole('button', { name: 'Choose the language' }).click();
  await page.getByRole('combobox', { name: 'Which language is this dictionary for?' }).fill('yoruba');
  await page.getByRole('dialog').getByRole('option').first().click();
  await expect(main(page)).toContainText('Language: Yoruba');
});

test('says that numbers mean little for a language written without spaces', async ({ page }) => {
  const note = main(page).getByText('This language is written without spaces between words.');
  await page.goto('./#/repair');
  await openDictionary(page, loose('yo', YORUBA));
  await expect(effect(page)).toBeVisible();
  await expect(note).toHaveCount(0);
  await page.reload();
  await openDictionary(page, loose('th', { aff: Buffer.from('SET UTF-8\n'), dic: Buffer.from('2\nบ้าน\nน้ำ\n') }));
  await expect(note).toBeVisible();
});

test('a dictionary that does not name its encoding is asked about, and somebody who can read it answers', async ({ page }) => {
  await openDictionary(page, loose('cs', CZECH));
  await expect(main(page)).toContainText('Are these words written correctly?');
  await expect(main(page)).toContainText('kùò');
  await page.getByRole('button', { name: 'No, their letters are wrong' }).click();
  await page.locator('.encoding-sample').filter({ hasText: 'kůň' }).first().click();
  await expect(main(page)).not.toContainText('Are these words written correctly?');
  await expect(page.getByRole('heading', { name: 'What gets in its way' })).toBeFocused();
  await box(page).fill('kůň čeština zzyx');
  await expect(underlined(page)).toHaveText(['zzyx']);
  const aff = (await save(page, 'cs.aff')).toString('latin1');
  expect(aff.startsWith('SET ISO8859-2\nTRY aeiou\n')).toBe(true);

  await page.getByRole('button', { name: 'Undo' }).first().click();
  await expect(main(page)).toContainText('Are these words written correctly?');
});
