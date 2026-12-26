import { readFile } from 'node:fs/promises';
import { expect, test } from 'vitest';
import { lettersBeyond } from '../src/typeface.ts';

const read = (path: string) => readFile(new URL(`../../../${path}`, import.meta.url), 'utf8');

test('the browser knows which letters are in the first font', async () => {
  const css = await read('apps/web/src/styles/tokens.css');
  const script = await read('scripts/build-first-letters.py');
  const inFont = [.../LETTERS = \(([^)]*)\)/.exec(script)![1]!.matchAll(/"([^"]*)"/g)].map(([, part]) => part).join('');
  const faces = [...css.matchAll(/font-family: 'First Letters';[^}]*unicode-range: ([^;]*);/g)].map(([, range]) => range!.replace(/\s+/g, ' '));
  expect(faces).toEqual([inFont, inFont]);
});

test('the app knows which letters come later', async () => {
  const range = /font-family: 'First Letters';[^}]*unicode-range: ([^;]*);/.exec(await read('apps/web/src/styles/tokens.css'))![1]!;
  const enough = ['The quick brown fox, 0–9.', 'Gbogbo ènìyàn ni a bí ní òmìnira; iyì àti ẹ̀tọ́ kọ̀ọ̀kan'.normalize('NFD'), 'Đường về nhà', 'Ӕмӕ зонд дӕр'];
  expect(enough.map((text) => lettersBeyond(range, text))).toEqual(['', '', '', '']);
  // Ewe, Hausa, Kazakh, Arabic.
  expect(['Eʋegbe, ɖevi ɖe', 'Ƙasar ɓera', 'Қазақ тілі', 'لغة'].map((text) => lettersBeyond(range, text))).toEqual(['ʋɖ', 'Ƙɓ', 'Ққ', 'لغة']);
});
