import { readFile } from 'node:fs/promises';
import { expect, test } from 'vitest';

const read = (path: string) => readFile(new URL(`../../../${path}`, import.meta.url), 'utf8');

test('the browser knows which letters are in the first font', async () => {
  const css = await read('apps/web/src/styles/tokens.css');
  const script = await read('scripts/build-first-letters.py');
  const inFont = [.../LETTERS = \(([^)]*)\)/.exec(script)![1]!.matchAll(/"([^"]*)"/g)].map(([, part]) => part).join('');
  const faces = [...css.matchAll(/font-family: 'First Letters';[^}]*unicode-range: ([^;]*);/g)].map(([, range]) => range!.replace(/\s+/g, ' '));
  expect(faces).toEqual([inFont, inFont]);
});
