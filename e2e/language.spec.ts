import { expect, makeProject, openExample, switchLanguage, test } from './support.ts';

test('speaks the language of the browser', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ locale: 'es-PE', baseURL: baseURL! });
  const page = await context.newPage();
  await page.goto('./');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Tu lengua no es una falta de ortografía.');
  await context.close();
});

test('switches to Arabic, turns around, and remembers it', async ({ page }) => {
  await openExample(page);
  await switchLanguage(page, 'ar');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('الكلمات');
  const { sheet, main } = await page.evaluate(() => ({
    sheet: document.querySelector('.page-sheet')!.getBoundingClientRect().left,
    main: document.querySelector('.workspace-main')!.getBoundingClientRect().left,
  }));
  expect(sheet).toBeLessThan(main);
  // The text itself still runs from left to right.
  await expect(page.locator('.page-sheet .sheet')).toHaveCSS('direction', 'ltr');
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('الكلمات');
  await switchLanguage(page, 'fr');
  await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Mots');
});

test('stays as it is when a translation cannot be fetched', async ({ page, problems }) => {
  await page.goto('./');
  await page.route('**/assets/*.js', (route) => route.abort());
  await page.locator('.language-menu select').selectOption('fr');
  await expect(page.getByText('The texts for this language could not be loaded.')).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  // The refused files are the point of this test.
  problems.length = 0;
});

test('has no text that translators cannot reach', async ({ page }) => {
  // The made-up language puts every translatable text between ⟦ and ⟧.
  await page.goto('./#/kit');
  await switchLanguage(page, 'en-XA');
  const untranslated = () =>
    page.evaluate(() => {
      const found: string[] = [];
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      let open = 0;
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const text = node.textContent!;
        // The user's own words, names and numbers are nobody's to translate.
        const isTheirs = node.parentElement!.closest('[translate=no], option, script, style, [lang]:not(html), code');
        if (open === 0 && !text.includes('⟦') && /\p{L}{2}/u.test(text) && !isTheirs) found.push(text);
        open += (text.match(/⟦/g)?.length ?? 0) - (text.match(/⟧/g)?.length ?? 0);
      }
      return found;
    });
  await page.goto('./#/');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('⟦');
  expect(await untranslated()).toEqual([]);
  await page.locator('.opening-actions .button-large').last().click();
  await expect(page.locator('.page-sheet .squiggle').first()).toBeAttached();
  for (const place of ['texts', 'letters', 'words', 'endings', 'try', 'home']) {
    await page.goto(page.url().replace(/\w+$/, place));
    await expect(page.locator(`.tab[aria-current][href$="/${place}"]`)).toBeVisible();
    expect(await untranslated(), place).toEqual([]);
  }
  for (const address of ['./#/new', './#/repair', './#/about']) {
    await page.goto(address);
    await expect(page.getByRole('heading', { level: 1, includeHidden: true })).toContainText('⟦');
    expect(await untranslated(), address).toEqual([]);
  }
});

test("a right-to-left project in a left-to-right interface", async ({ page }) => {
  await makeProject(page, 'uyghur');
  await expect(page.locator('.page-sheet .sheet')).toHaveCSS('direction', 'rtl');
  await expect(page.locator('.workspace-title bdi')).toHaveAttribute('dir', 'rtl');
  await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
});
