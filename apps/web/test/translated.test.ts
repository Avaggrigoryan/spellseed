import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { translatedShares } from '../build/translated.ts';
import { languages } from '../src/i18n/languages.ts';

const FOLDER = join(import.meta.dirname, '../src/i18n');
const count = (tag: string) =>
  readdirSync(join(FOLDER, tag)).filter((file) => file.endsWith('.json')).reduce((sum, file) => sum + Object.keys(JSON.parse(readFileSync(join(FOLDER, tag, file), 'utf8')) as object).length, 0);

it('knows how much of the interface each translation covers', () => {
  const shares = translatedShares();
  expect(Object.keys(shares).sort()).toEqual(languages.map(({ tag }) => tag).filter((tag) => tag !== 'en').sort());
  // Another test makes sure that a translation has no key that English lacks.
  for (const [tag, share] of Object.entries(shares)) expect(share).toBeCloseTo(count(tag) / count('en'), 10);
});
