import type { Page } from '@playwright/test';
import { expect, goToPlace, makeProject } from './support.ts';

const YORUBA = 'Gbogbo ènìyàn ni a bí ní òmìnira; iyì àti ẹ̀tọ́ kọ̀ọ̀kan sì dọ́gba. Wọ́n ní ẹ̀bùn ti làákàyè àti ti ẹ̀rí ọkàn.';
const ENGLISH = 'All human beings are born free and equal in dignity and rights. They are endowed with reason and conscience and should act towards one another in a spirit of brotherhood.';
/** Latin a in Cyrillic words, a name in Latin letters, a digit between letters and an apostrophe. */
const OSSETIAN = "Адӕймаг райгуырд сӕрибарӕй. Aдӕймaг Google зоны, ӕмæ зонд дӕр. Рай1гуырд ма'нӕ, иу-дыууӕ.";

const file = (name: string, content: string | Buffer) => ({ name, mimeType: 'application/octet-stream', buffer: Buffer.from(content) });

async function choose(page: Page, files: ReturnType<typeof file>[]): Promise<void> {
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: /^(Choose|Add) files$/ }).last().click();
  await (await chooser).setFiles(files);
}

/** The place "Texts" with everything on it that it can have to say. */
export async function openTroubledTexts(page: Page): Promise<void> {
  await makeProject(page, 'yor', 'Yorùbá');
  const lines = Array.from({ length: 12 }, () => YORUBA).join('\n');
  await choose(page, [file('Òwe.txt', YORUBA)]);
  await expect(page.locator('.text-row')).toHaveCount(1);
  await choose(page, [
    file('Òwe.txt', YORUBA),
    file('mix.txt', `${lines}\n${ENGLISH}\n${ENGLISH.toUpperCase()}\nẹ̀t\ufffd`),
    file('list.txt', Array.from({ length: 60 }, (_, index) => `ọmọ${'bdfgk'[index % 5]}${'aeiou'[(index / 5) % 5 | 0]}${'lmn'[index / 25 | 0]}a`).join('\n')),
    file('scan.pdf', '%PDF-1.7'),
    file('yo.dic', '1\nọmọ'),
    file('old.txt', Buffer.from([0x50, 0xf8, 0xed, 0x6c, 0x69, 0x9a, 0x20, 0x9e, 0x6c, 0x75, 0x0a])),
    file('older.txt', Buffer.from([0x9e, 0x6c, 0x75, 0x20, 0x50, 0xf8, 0xed, 0x6c, 0x69, 0x9a, 0x0a])),
  ]);
  // One file is read after the other.
  await expect(page.locator('.encoding-sample').first()).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText('looks like a list of words')).toBeVisible();
  await expect(page.getByText('is lost and shows as')).toBeVisible();
  const mix = page.locator('.text-row').filter({ hasText: 'mix' });
  await mix.getByRole('button', { name: 'Show the lines' }).last().click();
  await expect(mix.locator('.lines')).toBeVisible();
}

/** The place "Letters" with letters that need an answer. */
export async function openTroubledLetters(page: Page): Promise<void> {
  await makeProject(page, 'oss', 'Ирон');
  await choose(page, [file('text.txt', OSSETIAN)]);
  await expect(page.locator('.text-row')).toHaveCount(1);
  await goToPlace(page, 'letters');
  await expect(page.locator('.mixed-words')).toBeVisible();
}

/** Opens what is folded away in "Letters": a letter, and the effect of a change. */
export async function openLetterDetails(page: Page): Promise<void> {
  await page.locator('.alphabet button').first().click();
  await page.locator('.letter-detail button').click();
  await page.locator('.letter-detail input').fill('о');
  await page.locator('.letter-detail button').first().click();
  await expect(page.locator('.letter-detail .effect-examples')).toBeVisible();
}
