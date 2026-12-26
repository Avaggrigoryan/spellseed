import { createProject, defaultLanguage } from '@spellseed/core';
import { expect, expectNoSidewaysScroll, goToPlace, makeProject, openExample, openProject, switchLanguage, test } from './support.ts';
import { archive, YORUBA } from './troubled-dictionaries.ts';

const places = ['Texts', 'Letters', 'Words', 'Endings', 'Try it', 'Take it home'];

test('a new project, found by name', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('link', { name: 'Start with my language' }).click();
  const dialog = page.getByRole('dialog', { name: 'Start with my language' });
  const search = dialog.getByRole('combobox');
  await expect(search).toBeFocused();
  await search.fill('yoruba');
  await expect(dialog.getByRole('option').first()).toHaveText(/Yoruba.*yo/);
  await dialog.getByRole('option').first().click();
  await expect(dialog.getByLabel('What do its speakers call it?')).toHaveValue(/Yorùbá/);
  await expect(dialog.getByRole('radio', { name: 'From left to right' })).toBeChecked();
  await dialog.getByRole('button', { name: 'Create the project' }).click();

  await expect(page.locator('.workspace-title')).toContainText('Yorùbá');
  await expect(page.getByText('Saved on this device')).toBeVisible();
  for (const place of places) {
    await page.getByRole('navigation', { name: 'Steps' }).getByRole('link', { name: place }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(place);
    await expect(page).toHaveTitle(new RegExp(`^${place} – .*Yorùbá`));
    // Every place says what it is waiting for.
    await expect(page.getByRole('main').getByRole('heading', { level: 2 })).toBeVisible();
  }
  await page.getByRole('main').getByRole('button', { name: 'Put in a text' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Texts');
});

test('a language that is not in the list', async ({ page }) => {
  await page.goto('./#/new');
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('combobox').fill('Ñuu Savi');
  await dialog.getByRole('option', { name: 'Use “Ñuu Savi”' }).click();
  const code = dialog.getByLabel('Language code');
  await expect(code).toHaveValue('mis-x-nuusavi');
  await code.fill('m');
  await expect(dialog.getByText('“m” is not a valid language code.')).toBeVisible();
  await code.fill('mxv');
  await dialog.getByRole('button', { name: 'Create the project' }).click();
  await expect(page.locator('.workspace-title')).toHaveText('Ñuu Savi');
});

test('script and direction follow each other', async ({ page }) => {
  await page.goto('./#/new');
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('combobox', { name: 'Which language?' }).fill('ladino');
  await dialog.getByRole('option').first().click();
  await expect(dialog.getByRole('radio', { name: 'From right to left' })).toBeChecked();
  await dialog.getByLabel('Written in').selectOption('Latn');
  await expect(dialog.getByRole('radio', { name: 'From left to right' })).toBeChecked();
  await expect(dialog.getByText('Code: lad-Latn')).toBeVisible();
});

test('says so when a writing system is a poor fit', async ({ page }) => {
  await page.goto('./#/new');
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('combobox', { name: 'Which language?' }).fill('khmer');
  await dialog.getByRole('option').first().click();
  await expect(dialog.getByRole('alert')).toContainText('Khmer is written without spaces between words');
  await dialog.getByRole('button', { name: 'Create it anyway' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Texts');
});

test('asks for what is missing', async ({ page }) => {
  await page.goto('./#/new');
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Create the project' }).click();
  await expect(dialog.getByRole('combobox')).toHaveAttribute('aria-invalid', 'true');
  await expect(dialog.getByText('Choose a language, or type its name and use that.')).toBeVisible();
  await dialog.getByRole('combobox').fill('wolof');
  await dialog.getByRole('option').first().click();
  await dialog.getByLabel('What do its speakers call it?').fill(' ');
  await dialog.getByRole('button', { name: 'Create the project' }).click();
  await expect(dialog.getByText('Write the name of the language.')).toBeVisible();
});

test('several projects stay on the device until they are removed', async ({ page }) => {
  await makeProject(page, 'wolof');
  await makeProject(page, 'uyghur');
  await page.reload();
  await expect(page.locator('.workspace-title')).toHaveText('ئۇيغۇرچە');
  await page.getByRole('link', { name: 'Spellseed, all projects' }).click();
  const list = page.locator('.projects');
  await expect(list.locator('.project-link')).toHaveText(['ئۇيغۇرچە', /Wolof/]);

  await list.getByRole('button', { name: /^Remove .*Wolof/ }).click();
  const question = page.getByRole('dialog', { name: /^Remove .*Wolof.* from this device\?$/ });
  await question.getByRole('button', { name: 'Cancel' }).click();
  await expect(list.locator('.project-link')).toHaveCount(2);
  await list.getByRole('button', { name: /^Remove .*Wolof/ }).click();
  await question.getByRole('button', { name: 'Remove this project' }).click();
  await expect(list.locator('.project-link')).toHaveText(['ئۇيغۇرچە']);
  await page.reload();
  await expect(list.locator('.project-link')).toHaveText(['ئۇيغۇرچە']);
});

test('the page shows real text, and another passage on request', async ({ page }) => {
  await openExample(page);
  const sheet = page.getByRole('complementary', { name: 'The page' });
  await expect(sheet.locator('.page-sheet-count')).toHaveText(/\d+ (of \d+ words still underlined|words on this page are known)/);
  const before = await sheet.locator('.page-sheet-text').textContent();
  await sheet.getByRole('button', { name: 'Show another passage' }).click();
  await expect(sheet.locator('.page-sheet-text')).not.toHaveText(before!);
  await expect(sheet.getByText('of all your running text is known')).toBeVisible();
});

test('another place starts at its top', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 600 });
  await openExample(page);
  await goToPlace(page, 'try');
  // What to do next stands at the very end.
  await page.getByRole('main').getByRole('link', { name: 'Go to the words' }).click();
  await expect(page.locator('.ask-word')).toBeInViewport();
  expect(await page.evaluate(() => scrollY)).toBe(0);
});

test('a long title is cut at its end, whichever way the interface and the language run', async ({ page }) => {
  await page.setViewportSize({ width: 340, height: 600 });
  const beginningIsThere = async () => {
    const [title, first] = await page.locator('.workspace-title').evaluate((element) => {
      const range = document.createRange();
      range.setStart(document.createTreeWalker(element, NodeFilter.SHOW_TEXT).nextNode()!, 0);
      range.setEnd(range.startContainer, 1);
      return [element, range].map((each) => each.getBoundingClientRect()).map(({ left, right }) => ({ left, right }));
    });
    return first!.left >= title!.left && first!.right <= title!.right;
  };
  await openExample(page);
  await switchLanguage(page, 'ar');
  expect(await beginningIsThere()).toBe(true);
  await switchLanguage(page, 'en');
  await openProject(page, createProject(defaultLanguage('ur'), { title: 'Urdu word list for schools, 2026' }), 'texts');
  expect(await beginningIsThere()).toBe(true);
});

test('folds the page away on a phone, and keeps the current place in view', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await openExample(page);
  const sheet = page.getByRole('complementary', { name: 'The page' });
  await expect(sheet.locator('.page-sheet-text')).toBeHidden();
  await sheet.getByRole('button', { name: 'Show the page' }).click();
  await expect(sheet.locator('.page-sheet-text')).toBeVisible();
  for (const place of places) {
    const tab = page.getByRole('navigation', { name: 'Steps' }).getByRole('link', { name: place });
    await tab.click();
    await expect(tab).toBeInViewport({ ratio: 0.99 });
    await expectNoSidewaysScroll(page);
  }
});

test('saves a file and opens it again', async ({ page }, info) => {
  await makeProject(page, 'wolof', 'Wolof bu bees');
  await page.getByRole('button', { name: 'Menu' }).click();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('menuitem', { name: 'Save as a file' }).click(),
  ]);
  expect(download.suggestedFilename()).toBe('Wolof-bu-bees.spellseed');
  const file = info.outputPath('copy.spellseed');
  await download.saveAs(file);
  await expect(page.getByText('Saved as “Wolof-bu-bees.spellseed”.')).toBeVisible();

  const address = page.url();
  await page.getByRole('button', { name: 'Menu' }).click();
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.getByRole('menuitem', { name: 'Open a file' }).click(),
  ]);
  await chooser.setFiles(file);
  await expect(page).not.toHaveURL(address);
  await expect(page.locator('.workspace-title')).toHaveText('Wolof bu bees');
});

test('says what is wrong with a file that is no project', async ({ page }) => {
  await makeProject(page, 'wolof');
  await page.getByRole('button', { name: 'Menu' }).click();
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.getByRole('menuitem', { name: 'Open a file' }).click(),
  ]);
  await chooser.setFiles({ name: 'holiday.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('not a project') });
  await expect(page.getByText('“holiday.jpg” could not be opened. This is not a Spellseed project file.')).toBeVisible();
});

test('one window at a time changes a project', async ({ page, context }) => {
  await makeProject(page, 'wolof');
  const other = await context.newPage();
  await other.goto(page.url());
  await expect(other.locator('.workspace-title')).toContainText('Wolof');
  await expect(page.getByRole('heading', { name: 'This project is open in another window' })).toBeVisible();
  await page.getByRole('button', { name: 'Continue here' }).click();
  await expect(page.locator('.workspace-title')).toContainText('Wolof');
  await expect(other.getByRole('heading', { name: 'This project is open in another window' })).toBeVisible();
});

test('says when a project is not here', async ({ page }) => {
  await page.goto('./#/project/0123456789abcdef/words');
  await expect(page.getByRole('heading', { name: 'This project is not on this device' })).toBeVisible();
  await page.getByRole('link', { name: 'Go to your projects' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Your language');
});

test.describe('without what the browser has put aside', () => {
  // After the first moments everything is on the device, and no file has to be fetched any more.
  test.use({ serviceWorkers: 'block' });

  test('opens when the page is loaded again after the line broke off the first time', async ({ page, problems }) => {
    await page.route('**/assets/*.js', (route) => route.abort());
    await page.goto('./');
    await expect(page.getByText('If your connection broke off, load the page again.')).toBeVisible();
    await page.unroute('**/assets/*.js');
    await page.reload();
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    // The refused files are the point of this test.
    problems.length = 0;
  });

  test('says when a screen cannot be fetched', async ({ page, problems }) => {
    await page.goto('./');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.route('**/assets/About*', (route) => route.abort());
    await page.getByRole('link', { name: 'Licence and credits' }).click();
    await expect(page.getByRole('heading', { name: 'This part of Spellseed could not be loaded' })).toBeVisible();
    await expect(page.getByRole('main')).toBeFocused();
    await page.unroute('**/assets/About*');
    await page.getByRole('button', { name: 'Reload the page' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Licence and credits');
    // The refused file is the point of this test.
    problems.length = 0;
  });
});

test('a dictionary opened as a project is led to where it can be opened', async ({ page }) => {
  await page.goto('./');
  const open = async (name: string) => {
    const chooser = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: 'Open a saved project' }).click();
    await (await chooser).setFiles(archive(name, { 'yo.aff': YORUBA.aff, 'yo.dic': YORUBA.dic }));
  };
  await open('old.oxt');
  const message = page.locator('.toast');
  await expect(message).toContainText('“old.oxt” is a spelling dictionary, not a project. You can open it under “Repair a dictionary”.');
  await message.getByRole('button', { name: 'Open it there' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Repair “old.oxt”');

  // Changes that nobody has saved are not lost to a second one.
  await page.getByRole('button', { name: /^Put right what is safe/ }).click();
  await expect(page.locator('.repair-done').first()).toBeAttached();
  await page.evaluate(() => (location.hash = '#/'));
  await open('new.oxt');
  await message.getByRole('button', { name: 'Open it there' }).click();
  await expect(message).toContainText('“new.oxt” was not opened');
  await expect(page.locator('.repair-done').first()).toBeAttached();
});
