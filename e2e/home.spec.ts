import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import type { Page, TestInfo } from '@playwright/test';
import { createProject, defaultLanguage, newSource, unpackProject, type Decision, type Project } from '@spellseed/core';
import { createEngine } from '@spellseed/engine';
import { strFromU8, unzipSync } from 'fflate';
import { expect, goToPlace, holdable, openExample, openProject, reloadWhenSaved, switchLanguage, test, whileBusy } from './support.ts';

const YORUBA = { ...defaultLanguage('yo'), name: 'Yorùbá', englishName: 'Yoruba' };
const WORDS = ['ilé', 'wa', 'dára', 'ọjà', 'ẹ̀tọ́'];

function yoruba(): Project {
  const project = createProject(YORUBA, { title: 'Ìwé mi' });
  project.sources = [
    { ...newSource({ title: 'Open book', text: 'Ilé wa dára. Ẹ̀tọ́ ni ọjà.' }, YORUBA), licence: 'CC0-1.0' },
    newSource({ title: 'Letters', text: 'Lẹ́tà àṣírí mi nìyí.' }, YORUBA),
  ];
  project.decisions = new Map(WORDS.map((word): [string, Decision] => [word, { word, verdict: 'yes' }]));
  return project;
}

const part = (page: Page, title: string) => page.locator('.part').filter({ has: page.getByRole('heading', { name: title, exact: true, level: 3 }) });

/** Presses a button and gives back what the browser saved. */
async function save(page: Page, info: TestInfo, button: string): Promise<{ name: string; path: string; bytes: Uint8Array }> {
  const waiting = page.waitForEvent('download');
  await page.getByRole('button', { name: button, exact: true }).click();
  const download = await waiting;
  const name = download.suggestedFilename();
  const path = info.outputPath(name);
  await download.saveAs(path);
  return { name, path, bytes: new Uint8Array(await readFile(path)) };
}

/** What real Hunspell says with the two files of a package. */
async function check(aff: Uint8Array, dic: Uint8Array, words: string[]): Promise<boolean[]> {
  const engine = await createEngine(aff, dic);
  const answers = words.map((word) => engine.check(word));
  engine.dispose();
  return answers;
}

const TRIED = ['ilé', 'Ilé', 'ẸTỌ́', 'Ẹ̀TỌ́', 'ọjà', 'ile', 'àṣírí'];
const EXPECTED = [true, true, false, true, true, false, false];

test('says what has been made, large', async ({ page }) => {
  await openExample(page);
  await goToPlace(page, 'home');
  const cover = page.locator('.cover');
  await expect(cover.locator('.cover-name')).toHaveText('Talori');
  await expect(cover).toContainText('Your language is not a spelling mistake.');
  await expect(cover).toContainText(/A spell checker that knows [\d,]+ words/);
  // The example knows 69 of 100 words. Nobody is told that this is finished.
  await expect(cover).toContainText('It is still a draft, and every file says so.');
  await cover.getByRole('link', { name: 'See the numbers' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Try it' })).toBeVisible();
});

test.describe('the title page', () => {
  test('goes into the project when a field is left, as one step', async ({ page }) => {
    await openProject(page, yoruba(), 'home');
    const title = page.getByLabel('Title', { exact: true });
    await expect(title).toHaveValue('Ìwé mi');
    await title.fill('Ìwé Atúmọ̀');
    await expect(page.locator('.workspace-title')).toHaveText('Ìwé mi');
    await title.press('Tab');
    await expect(page.locator('.workspace-title')).toHaveText('Ìwé Atúmọ̀');
    await page.getByLabel('Made by').fill('Adé\n\n  Bọ́lá \n');
    await page.getByLabel('Contact').fill('https://example.org/yoruba');
    await page.getByLabel('Contact').blur();
    await reloadWhenSaved(page);
    await expect(page.getByLabel('Made by')).toHaveValue('Adé\nBọ́lá');
    await expect(page.getByLabel('Contact')).toHaveValue('https://example.org/yoruba');
  });

  test('keeps what was typed when somebody leaves in the middle, and undo empties the field', async ({ page }) => {
    await openProject(page, yoruba(), 'home');
    await page.getByLabel('Description').fill('Fún ilé-ìwé');
    await page.evaluate(() => (location.hash = location.hash.replace(/\w+$/, 'try')));
    await expect(page.getByRole('heading', { level: 1, name: 'Try it' })).toBeVisible();
    await goToPlace(page, 'home');
    await expect(page.getByLabel('Description')).toHaveValue('Fún ilé-ìwé');
    await page.getByRole('button', { name: 'Menu' }).click();
    await page.getByRole('menuitem', { name: 'Undo' }).click();
    await expect(page.getByLabel('Description')).toHaveValue('');
  });

  test('keeps it, too, when the whole project is left in the middle', async ({ page }) => {
    await openProject(page, yoruba(), 'home');
    const home = page.url();
    await page.goto('./#/');
    await page.goto(home);
    await page.getByLabel('Title', { exact: true }).fill('Ìwé Atúmọ̀');
    await page.goBack();
    await expect(page.getByRole('link', { name: /Ìwé Atúmọ̀/ })).toBeVisible();
    await page.goForward();
    await expect(page.getByLabel('Title', { exact: true })).toHaveValue('Ìwé Atúmọ̀');
  });

  test('asks before the page closes on something half typed, and stores it when another app comes to the front', async ({ page }) => {
    await openProject(page, yoruba(), 'home');
    const description = page.getByLabel('Description');
    await description.click();
    await page.keyboard.insertText('Fún ilé-ìwé');
    const asked = page.waitForEvent('dialog');
    // Staying is an answer the browser does not report to the one who wanted to load the page again.
    await page.evaluate(() => void setTimeout(() => location.reload()));
    const question = await asked;
    expect(question.type()).toBe('beforeunload');
    await question.dismiss();
    await reloadWhenSaved(page);
    await expect(description).toHaveValue('Fún ilé-ìwé');

    const title = page.getByLabel('Title', { exact: true });
    const inProject = page.locator('.workspace-title');
    await title.fill('Ìwé ');
    await page.evaluate(() => {
      Object.defineProperty(document, 'hidden', { value: true });
      document.dispatchEvent(new Event('visibilitychange'));
      // Browsers send this to the field as well, although it keeps the focus.
      document.activeElement!.dispatchEvent(new FocusEvent('blur'));
    });
    await expect(inProject).toHaveText('Ìwé');
    await expect(title).toBeFocused();
    // It is still as it was left, and one can go on in the middle of the line.
    await expect(title).toHaveValue('Ìwé ');
    await page.keyboard.press('End');
    await page.keyboard.insertText('Atúmọ̀');
    await title.press('Tab');
    await expect(inProject).toHaveText('Ìwé Atúmọ̀');
    // Coming and going without writing makes no further step.
    await title.focus();
    await title.evaluate((field) => field.dispatchEvent(new FocusEvent('blur')));
    await title.press('Tab');
    for (const before of ['Ìwé', 'Ìwé mi']) {
      await page.getByRole('main').focus();
      await page.keyboard.press('ControlOrMeta+z');
      await expect(inProject).toHaveText(before);
    }
  });

  test('explains what it means to have no licence, and takes any other', async ({ page }, info) => {
    await openProject(page, yoruba(), 'home');
    await expect(page.getByLabel('Not decided yet')).toBeChecked();
    await expect(page.getByText('Without a licence nobody else may legally pass the dictionary on')).toBeVisible();
    await page.getByLabel(/^CC-BY-SA-4\.0/).check();
    await expect(page.getByText('Without a licence nobody else')).toHaveCount(0);
    await page.getByLabel('Something else').check();
    await page.getByLabel('Name of the licence').fill('Only for schools');
    await page.getByLabel('Name of the licence').blur();
    const { bytes } = await save(page, info, 'Download the Hunspell files');
    expect(strFromU8(unzipSync(bytes)['LICENSE.txt']!)).toContain('Only for schools');
    await reloadWhenSaved(page);
    await expect(page.getByLabel('Something else')).toBeChecked();
    await expect(page.getByLabel('Name of the licence')).toHaveValue('Only for schools');
    // One of those in the list stays there as well when it is typed.
    await page.getByLabel('Name of the licence').fill('CC0-1.0');
    await page.getByLabel('Name of the licence').blur();
    await expect(page.getByLabel('Name of the licence')).toHaveValue('CC0-1.0');
  });

  test('says at the field what is wrong with a version, however busy the worker is', async ({ page }) => {
    await holdable(page);
    await openProject(page, yoruba(), 'home');
    const version = page.getByLabel('Version');
    await whileBusy(page, async () => {
      await version.fill('one');
      await version.blur();
      await expect(page.getByText('“one” is not a version number.')).toBeVisible();
      await expect(version).toHaveAttribute('aria-invalid', 'true');
    }, async () => {
      await version.fill('1.2');
      await version.blur();
      await expect(page.getByText('is not a version number')).toHaveCount(0);
    });
  });
});

test.describe('what is downloaded works', () => {
  test('LibreOffice', async ({ page }, info) => {
    await openProject(page, yoruba(), 'home');
    const { name, bytes } = await save(page, info, 'Download for LibreOffice');
    expect(name).toBe('yo-spelling-0.1.0-draft.oxt');
    const files = unzipSync(bytes);
    expect(strFromU8(files['description.xml']!)).toContain('<version value="0.1.0"/>');
    expect(await check(files['dictionaries/yo.aff']!, files['dictionaries/yo.dic']!, TRIED)).toEqual(EXPECTED);
    // The next steps open by themselves, and are those of the package.
    const libreOffice = part(page, 'LibreOffice');
    await expect(libreOffice.getByRole('status')).toHaveText('“yo-spelling-0.1.0-draft.oxt” is in your downloads.');
    await expect(libreOffice.getByText('In LibreOffice, open Tools > Extensions')).toBeVisible();
    await expect(libreOffice.getByText('choose Yorùbá (Yoruba)')).toBeVisible();
  });

  test('Firefox, with an id of its own', async ({ page }, info) => {
    await holdable(page);
    await openProject(page, yoruba(), 'home');
    const idIn = async () => {
      const { name, bytes } = await save(page, info, 'Download the add-on');
      expect(name).toBe('yo-spelling-0.1.0-draft.xpi');
      const files = unzipSync(bytes);
      expect(await check(files['dictionaries/yo.aff']!, files['dictionaries/yo.dic']!, TRIED)).toEqual(EXPECTED);
      return JSON.parse(strFromU8(files['manifest.json']!)).browser_specific_settings.gecko.id as string;
    };
    expect(await idIn()).toBe('yo@dictionaries.spellseed');
    const firefox = part(page, 'Firefox and Thunderbird');
    await expect(firefox).toContainText('Firefox only takes add-ons that Mozilla has signed');
    const id = firefox.getByLabel('Id of the add-on');
    await whileBusy(page, async () => {
      await id.fill('my dictionary');
      await id.blur();
      await expect(firefox.getByText('Firefox would refuse this id.')).toBeVisible();
      await expect(firefox.getByRole('button', { name: 'Download the add-on' })).toBeDisabled();
    }, async () => {
      await id.fill('yoruba@example.org');
      await id.blur();
      await expect(firefox.getByRole('button', { name: 'Download the add-on' })).toBeEnabled();
    });
    expect(await idIn()).toBe('yoruba@example.org');
  });

  test('the Hunspell files and the lists', async ({ page }, info) => {
    await openProject(page, yoruba(), 'home');
    const zip = unzipSync((await save(page, info, 'Download the Hunspell files')).bytes);
    expect(await check(zip['yo.aff']!, zip['yo.dic']!, TRIED)).toEqual(EXPECTED);
    // The words of the texts go out, the texts do not.
    expect(Object.values(zip).map((file) => strFromU8(file)).join('\n')).not.toContain('Lẹ́tà àṣírí');
    const list = await save(page, info, 'Download the word list');
    expect(strFromU8(list.bytes).trim().split(/\r?\n/).sort()).toEqual([...WORDS].sort());
    const keyman = await save(page, info, 'Download for Keyman');
    expect(strFromU8(keyman.bytes)).toMatch(/^ọjà\t1$/m);
  });

  test('the report card, once there is one', async ({ page }, info) => {
    await openExample(page);
    await goToPlace(page, 'home');
    const card = await save(page, info, 'Download the report card');
    const { grade, textWords } = JSON.parse(strFromU8(card.bytes)) as { grade: string; textWords: number };
    expect(grade).not.toBe('not-enough-text');
    expect(textWords).toBeGreaterThan(5000);
  });

  test('the page for everybody else, in the language of the interface', async ({ page, context }, info) => {
    await openProject(page, yoruba(), 'home');
    const { name, path } = await save(page, info, 'Download the page');
    expect(name).toBe('yo-checker-0.1.0-draft.html');
    const checker = await context.newPage();
    const errors: string[] = [];
    checker.on('pageerror', (error) => errors.push(error.message));
    await checker.goto(pathToFileURL(path).href);
    await expect(checker.locator('html')).toHaveAttribute('lang', 'en');
    await checker.locator('#text').fill('Ilé wa ní ojà');
    await expect(checker.locator('#copy-of-text .squiggle')).toHaveText(['ní', 'ojà']);
    await checker.locator('#unlisted button').filter({ hasText: 'ojà' }).click();
    await checker.locator('#suggestions button', { hasText: /^ọjà$/ }).click();
    await expect(checker.locator('#text')).toHaveValue('Ilé wa ní ọjà');
    expect(errors).toEqual([]);
    await checker.close();
  });

  test('the example, with everything it knows', async ({ page }, info) => {
    await openExample(page);
    await goToPlace(page, 'home');
    const said = Number(/knows ([\d,]+) words/.exec((await page.locator('.cover-words').textContent())!)![1]!.replace(',', ''));
    const list = strFromU8((await save(page, info, 'Download the word list')).bytes).trim().split(/\r?\n/);
    expect(list).toHaveLength(said);
    const files = unzipSync((await save(page, info, 'Download the Hunspell files')).bytes);
    const [aff, dic] = ['.aff', '.dic'].map((ending) => files[Object.keys(files).find((file) => file.endsWith(ending))!]!);
    expect(await check(aff!, dic!, list)).toEqual(list.map(() => true));
  });
});

test('a word that was added in "Try it" is in the page one takes home', async ({ page, context }, info) => {
  await openExample(page);
  await goToPlace(page, 'try');
  await page.getByRole('textbox', { name: /^Your text in/ }).fill('Nelami donat zzyx.');
  await page.locator('.try-side').getByRole('button', { name: 'zzyx' }).click();
  await page.locator('.try-popover').getByRole('button', { name: 'Add “zzyx” to the word list' }).click();
  await expect(page.locator('.try-result > :not([data-hidden])')).toHaveText('All 3 words are in the list');
  await goToPlace(page, 'home');
  const { path } = await save(page, info, 'Download the page');
  const checker = await context.newPage();
  await checker.goto(pathToFileURL(path).href);
  await checker.locator('#text').fill('Nelami donat zzyx zzyxx.');
  await expect(checker.locator('#copy-of-text .squiggle')).toHaveText(['zzyxx']);
});

test('shares the project with or without its texts, and never the private ones', async ({ page }, info) => {
  await openProject(page, yoruba(), 'texts');
  await page.getByRole('button', { name: 'Edit details of “Letters”' }).click();
  await page.getByRole('dialog').getByLabel('Keep this text out of shared files').check();
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await goToPlace(page, 'home');
  const share = page.getByRole('region', { name: 'Pass on the project' });
  await expect(share.getByRole('row').filter({ hasText: 'The texts themselves' })).toContainText('1 of 2 texts');
  await expect(share).toContainText('1 text is kept out of shared files. It is in neither of the two and stays only on this device');

  const withTexts = await save(page, info, 'Save the project with texts');
  // A Mac may take the accents of a file name apart.
  expect(withTexts.name.normalize('NFC')).toBe('Ìwé-mi.spellseed');
  const opened = unpackProject(withTexts.bytes);
  expect(opened.sources.map(({ title, text }) => [title, text])).toEqual([['Open book', 'Ilé wa dára. Ẹ̀tọ́ ni ọjà.'], ['Letters', undefined]]);
  expect(opened.sharedCounts?.get('àṣírí')).toBe(1);

  const without = await save(page, info, 'Save the project without texts');
  expect(without.name.normalize('NFC')).toBe('Ìwé-mi-without-texts.spellseed');
  expect(unpackProject(without.bytes).sources.map(({ text }) => text)).toEqual([undefined, undefined]);
  expect(unpackProject(without.bytes).decisions.size).toBe(WORDS.length);
});

test('leads to the words when there is none in the list yet', async ({ page }) => {
  await openProject(page, { ...yoruba(), decisions: new Map([['ilé', { word: 'ilé', verdict: 'no' } as Decision]]) }, 'home');
  await expect(page.getByRole('heading', { name: 'There are no words in the list yet' })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Download/ })).toHaveCount(0);
  await page.getByRole('link', { name: 'Go to the words' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Words' })).toBeVisible();
});

test('works in Arabic from right to left', async ({ page }) => {
  await openProject(page, yoruba(), 'home');
  await switchLanguage(page, 'ar');
  await expect(page.locator('.cover-name')).toHaveText('Yorùbá');
  const [name, cover] = [(await page.locator('.cover-name .squiggle').boundingBox())!, (await page.locator('.cover').boundingBox())!];
  expect(name.x + name.width).toBeGreaterThan(cover.width / 2);
});

test('says how good a dictionary is that came without its texts', async ({ page }, info) => {
  await openExample(page);
  await goToPlace(page, 'home');
  const standing = page.locator('.cover-note > :not([data-hidden])');
  await expect(standing).toContainText('It is still a draft');
  const { path } = await save(page, info, 'Save the project without texts');
  await openProject(page, unpackProject(await readFile(path)), 'home');
  await expect(standing).toContainText('It is still a draft');
  await save(page, info, 'Download the report card');
});

test('offers no report card before there is enough text for one', async ({ page }) => {
  await openProject(page, yoruba(), 'home');
  await expect(part(page, 'Report card')).toContainText('There is no report card yet. It takes 5,000 words of text.');
  await expect(part(page, 'Report card').getByRole('button')).toHaveCount(0);
});
