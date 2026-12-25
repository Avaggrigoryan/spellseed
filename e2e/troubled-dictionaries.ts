import type { Page } from '@playwright/test';
import { writeZip } from '@spellseed/core';
import { expect } from './support.ts';

/** Small dictionaries that together have every kind of mistake the program knows. */

const utf8 = (text: string) => Buffer.from(text, 'utf8');

/** Yoruba. The third rule was forgotten in the count, so Hunspell reads nothing after it. */
export const YORUBA = {
  aff: utf8(
    [
      '# Written by hand', 'SET UTF-8', 'TRY abdefgilmnorstuwy', 'PFX E 0 oní .', 'REP 1', 'REP e ẹ', 'REP o ọ',
      'SFX A Y 2', 'SFX A 0 bìnrin .', 'SFX A 0 kùnrin .', 'SFX A 0 dé .',
      'SFX B Y 2', 'SFX B 0 lé .', '', 'SFX B 0 lọ .',
      'SFX C Y 1', 'SFX C a o e', 'SFX D Y 1', 'SFX D 0 fún .',
    ].join('\n') + '\n',
  ),
  dic: Buffer.concat([
    utf8('\ufeff20\nọmọ/A\nọmọ/A\ngbà/B\nṣe/BX\nwá/C\nilé \nẹ̀kọ́\nba\u0301ta\nwọ\u043d\nìyá\nf'),
    Buffer.from([0xfc]),
    utf8('n\n'),
  ]),
};

/** Uyghur, from right to left. Without SET and without the number of words Hunspell knows nothing at all. */
export const UYGHUR = {
  aff: utf8('TRY ائە\nSFX é Y 1\nSFX é 0 لار .\n'),
  dic: utf8('بالا/é\nئادەم\nمەكتەپ/é\n'),
};

export const YORUBA_TEXT = 'Ọmọ náà lọ sí ilé ìwé. Ọmọbìnrin náà gbà á. Ọmọdé kan wá sí ilé.';

type Upload = { name: string; mimeType: string; buffer: Buffer };
const upload = (name: string, buffer: Buffer): Upload => ({ name, mimeType: 'application/octet-stream', buffer });

export const loose = (name: string, { aff, dic }: { aff: Buffer; dic: Buffer }) => [upload(`${name}.aff`, aff), upload(`${name}.dic`, dic)];

export const archive = (name: string, files: Record<string, Buffer | string>) =>
  upload(name, Buffer.from(writeZip(Object.entries(files).map(([path, content]) => [path, new Uint8Array(Buffer.from(content))]))));

export async function chooseDictionary(page: Page, files: Upload | Upload[]): Promise<void> {
  if (!page.url().endsWith('#/repair')) await page.goto('./#/repair');
  await page.locator('.file-drop input').setInputFiles(files);
}

export async function openDictionary(page: Page, files: Upload | Upload[]): Promise<void> {
  await chooseDictionary(page, files);
  await expect(page.locator('.repair-effect')).toBeVisible();
}

/** Shows a troubled dictionary in all its states and calls `visit` in each. Uses no texts of the interface, so it works in every language. */
export async function everyRepair(page: Page, visit: (state: string) => Promise<void>): Promise<void> {
  const openPlaces = () => page.evaluate(() => document.querySelectorAll('details').forEach((details) => (details.open = true)));
  await chooseDictionary(page, loose('yo', YORUBA)[0]!);
  await expect(page.locator('.notice-problem')).toBeVisible();
  await visit('half a dictionary');
  await chooseDictionary(page, archive('two.oxt', { 'yo.aff': YORUBA.aff, 'yo.dic': YORUBA.dic, 'ug.aff': UYGHUR.aff, 'ug.dic': UYGHUR.dic }));
  await expect(page.locator('.repair-choice .button')).toHaveCount(2);
  await visit('which one');
  await page.locator('.repair-choice .button').first().click();
  await expect(page.locator('.repair-effect')).toBeVisible();
  await openPlaces();
  await visit('Uyghur');
  await page.locator('.repair-head .button-quiet').last().click();
  await openDictionary(page, archive('yo.xpi', { 'manifest.json': '{"dictionaries":{"yo":"yo.dic"}}', 'yo.aff': YORUBA.aff, 'yo.dic': YORUBA.dic, 'META-INF/mozilla.rsa': 'x' }));
  await openPlaces();
  await page.locator('.try-box').fill(`${YORUBA_TEXT} zzyx zzyx`);
  await expect(page.locator('.repair-known')).toBeVisible();
  await visit('Yoruba');
  await page.locator('.repair-all .button').click();
  await expect(page.locator('.repair-done').first()).toBeVisible();
  await page.locator('.repair-words .button').first().click();
  await page.locator('.repair-words .button-quiet').first().click();
  await page.locator('.repair-edit input').fill('ọmọdé');
  await page.locator('.repair-edit .button').last().click();
  await expect(page.locator('.repair-edit + div li')).toHaveCount(2);
  await expect(page.locator('.repair-save .button')).toBeVisible();
  await visit('Yoruba, changed');
  await page.locator('.repair-edit .button').first().click();
  await expect(page.locator('.field-error')).toBeVisible();
  await page.locator('.repair-head .button-quiet').last().click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await visit('leaving it');
}
