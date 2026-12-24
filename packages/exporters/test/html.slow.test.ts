import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import AxeBuilder from '@axe-core/playwright';
import { chromium, type Browser, type BrowserContextOptions, type Page } from '@playwright/test';
import { afterAll, describe, expect, it } from 'vitest';
import { toHtmlChecker, type HtmlCheckerOptions, type PackageInput } from '../src/index.ts';
import { fixtures, input } from './fixtures.ts';

const browser: Browser | null = await chromium.launch().catch(() => null);
const folder = mkdtempSync(join(tmpdir(), 'spellseed-html-'));

afterAll(async () => {
  await browser?.close();
  rmSync(folder, { recursive: true, force: true });
});

/** Opens the page from the disk, as people will, and fails on any script error or attempt to reach the network. */
async function open(
  value: PackageInput, options: BrowserContextOptions = {}, pageOptions: HtmlCheckerOptions = {},
): Promise<Page & { complaints: string[] }> {
  const file = join(folder, `${value.project.language.tag}.html`);
  writeFileSync(file, toHtmlChecker(value, pageOptions).bytes);
  const context = await browser!.newContext(options);
  const page = await context.newPage();
  const complaints: string[] = [];
  page.on('pageerror', (error) => complaints.push(String(error)));
  page.on('console', (message) => complaints.push(message.text()));
  page.on('request', (request) => {
    if (!/^(file|data):/.test(request.url())) complaints.push(request.url());
  });
  await page.goto(pathToFileURL(file).href);
  return Object.assign(page, { complaints });
}

const underlined = (page: Page): Promise<string[]> => page.locator('#copy-of-text .squiggle:not(.held)').allTextContents();
const settled = (page: Page, status: RegExp | string): Promise<void> => page.waitForFunction(
  ([source]) => new RegExp(source!).test(document.getElementById('status')!.textContent!),
  [typeof status === 'string' ? `^${status}$` : status.source],
).then(() => undefined);

describe.skipIf(browser === null)('the one-page checker in Chromium', () => {
  it('underlines what is not in the list, also inside punctuation, and leaves addresses alone', async () => {
    const page = await open(input(fixtures.cy));
    await settled(page, /^Words that are not in the list get a red line/);
    await page.fill('#text', 'Llyfrau, «llyfrr» a LLYFR.\n\nGwelwch https://example.org/llyfrr: tŷ (colegg)!');
    await page.locator('#text').blur();
    await settled(page, 'Words not in the list: 4');
    expect(await underlined(page)).toEqual(['llyfrr', 'a', 'Gwelwch', 'colegg']);
    expect(await page.locator('#unlisted button').allTextContents()).toEqual(['llyfrr', 'a', 'Gwelwch', 'colegg']);
    await page.fill('#text', 'Llyfr');
    await settled(page, 'Every word is in the list');
    expect(page.complaints).toEqual([]);
    await page.context().close();
  });

  it('waits with the red line until the word is finished', async () => {
    const page = await open(input(fixtures.cy));
    await page.locator('#text').pressSequentially('llyfr col');
    await settled(page, 'Words not in the list: 1');
    expect(await underlined(page)).toEqual([]);
    await page.keyboard.type(' ');
    await expect.poll(() => underlined(page)).toEqual(['col']);
    await page.context().close();
  });

  it('replaces the word that was clicked with a suggestion, and undoes it', async () => {
    const page = await open(input(fixtures.cy));
    await page.fill('#text', 'llyfrr llyfr\nllyfrr');
    await settled(page, 'Words not in the list: 1');
    const second = (await page.locator('#copy-of-text .squiggle').nth(1).boundingBox())!;
    await page.mouse.click(second.x + second.width / 2, second.y + second.height / 2);
    await page.locator('#suggestions button', { hasText: /^llyfr$/ }).click();
    expect(await page.inputValue('#text')).toBe('llyfrr llyfr\nllyfr');
    expect(await page.locator('#popover').isVisible()).toBe(false);
    await page.keyboard.press('Control+z');
    expect(await page.inputValue('#text')).toBe('llyfrr llyfr\nllyfrr');
    await page.context().close();
  });

  it('works by keyboard alone, and stops underlining a word when told to', async () => {
    const page = await open(input(fixtures.cy));
    await page.fill('#text', 'newydd llyfr newydd');
    await settled(page, 'Words not in the list: 1');
    await page.locator('#unlisted button').focus();
    await page.keyboard.press('Enter');
    expect(await page.locator('#popover').isVisible()).toBe(true);
    await page.keyboard.press('Escape');
    expect(await page.locator('#unlisted button').evaluate((button) => button === document.activeElement)).toBe(true);
    await page.keyboard.press('Enter');
    await page.locator('#leave').focus();
    await page.keyboard.press('Enter');
    await settled(page, 'Every word is in the list');
    expect(await underlined(page)).toEqual([]);
    await page.context().close();
  });

  it('copies the text', async () => {
    const page = await open(input(fixtures.adlam), { permissions: ['clipboard-read'] });
    await page.fill('#text', '𞤆𞤵𞤤𞤢𞤪 𞤨𞤵𞤤𞤢𞤪');
    await page.click('#copy');
    await page.waitForFunction(() => document.getElementById('copy')!.textContent === 'Copied');
    await page.fill('#text', '');
    await page.focus('#text');
    await page.keyboard.press('Control+v');
    expect(await page.inputValue('#text')).toBe('𞤆𞤵𞤤𞤢𞤪 𞤨𞤵𞤤𞤢𞤪');
    await page.context().close();
  });

  it.each([
    ['cy' as const, "Llyfrau newydd: llyfrr, colegg a'i dŷ.  Dau fwlch, gair-hir-iawn-iawn-iawn-gyda-chysylltnodau\ta thab. "],
    ['azeri' as const, 'کیتابلار سۆز، دیلل (کیتابب) 123 abc سۆزلر. '],
    ['igbo' as const, 'Ọ̀kụ dị n’ụlọ akwụkwọ ahụ, ma ụlo ọzọ adịghị mma. '],
  ])('breaks the lines of the red marks where the text breaks (%s)', async (name, sentence) => {
    const page = await open(input(fixtures[name]));
    await page.fill('#text', `${sentence.repeat(7)}\n\n${'w'.repeat(90)}\n${sentence}\n`);
    await settled(page, /^Words not in the list: \d+$/);
    for (const width of [320, 375, 411, 600, 768, 1023, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      const [text, marks, overflow] = await page.evaluate(() => {
        const box = document.getElementById('text')!;
        const copy = document.getElementById('copy-of-text')!;
        // Both without their least height, so that each says how high its own lines are.
        box.style.blockSize = '0';
        copy.style.minBlockSize = '0';
        const heights = [box.scrollHeight, copy.getBoundingClientRect().height, document.documentElement.scrollWidth - innerWidth];
        box.style.blockSize = copy.style.minBlockSize = '';
        return heights as [number, number, number];
      });
      expect(Math.abs(text - marks), `at ${width} pixels`).toBeLessThan(2);
      expect(overflow).toBeLessThanOrEqual(0);
    }
    await page.context().close();
  });

  it('lets an untranslated sentence end where English ends, on the right-to-left side of the page', async () => {
    const page = await open(input(fixtures.azeri), {}, { strings: { copy: 'کوپی' } });
    const [first, last, paragraph] = await page.evaluate(() => {
      const element = [...document.querySelectorAll('main > .quiet')].find((p) => p.textContent!.startsWith('An underlined'))!;
      const at = (index: number): number => {
        const range = document.createRange();
        range.setStart(element.firstChild!, index);
        range.setEnd(element.firstChild!, index + 1);
        return range.getBoundingClientRect().x;
      };
      const box = element.getBoundingClientRect();
      const text = document.createRange();
      text.selectNodeContents(element);
      return [at(0), at(element.textContent!.length - 1), Math.abs(text.getBoundingClientRect().right - box.right)] as const;
    });
    expect(last).toBeGreaterThan(first);
    expect(paragraph).toBeLessThan(1);
    await page.context().close();
  });

  it('runs nothing that people typed', async () => {
    const evil = '</script><img src=x onerror="document.title=\'taken over\'">';
    const value = input({ language: { ...fixtures.cy.language, name: evil }, words: { [evil]: [], llyfr: [] } });
    value.project.info.title = evil;
    value.project.sources = [{ id: 'a', title: evil, shareText: true, sha256: '', words: 3 }];
    const page = await open(value);
    await page.fill('#text', `${evil} llyfrr`);
    await settled(page, /^Words not in the list/);
    expect(await page.locator('h1').textContent()).toBe(evil);
    expect(await page.locator('img').count()).toBe(0);
    expect(await page.title()).toContain('</script>');
    expect(page.complaints).toEqual([]);
    await page.context().close();
  });

  it.each(['light', 'dark'] as const)('has no accessibility problem that axe can find (%s)', async (colorScheme) => {
    const page = await open(input(fixtures.azeri, { report: null }), { colorScheme });
    await page.fill('#text', 'کیتابب سۆز');
    await settled(page, 'Words not in the list: 1');
    await page.click('#unlisted button');
    // axe brings the types of another Playwright version along.
    const axe = new AxeBuilder({ page: page as unknown as ConstructorParameters<typeof AxeBuilder>[0]['page'] });
    const { violations } = await axe.analyze();
    expect(violations.map(({ id, nodes }) => `${id}: ${nodes.map((node) => node.html).join(' ')}`)).toEqual([]);
    await page.context().close();
  });

  it('prints the whole text and none of the buttons', async () => {
    const page = await open(input(fixtures.cy));
    await page.fill('#text', 'llyfr llyfrr');
    await settled(page, 'Words not in the list: 1');
    await page.emulateMedia({ media: 'print' });
    expect(await page.locator('#copy-of-text').evaluate((copy) => getComputedStyle(copy).color)).toBe('rgb(23, 37, 122)');
    expect(await page.locator('button:visible, textarea:visible').count()).toBe(0);
    await page.context().close();
  });
});
