import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const FOLDER = join(import.meta.dirname, '../src/i18n');

const keysIn = (folder: string): Set<string> =>
  new Set(
    readdirSync(folder)
      .filter((file) => file.endsWith('.json'))
      .flatMap((file) => Object.keys(JSON.parse(readFileSync(join(folder, file), 'utf8')) as object).map((key) => `${file}:${key}`)),
  );

/** How much of the interface each translation covers, from 0 to 1. The language menu says so. */
export function translatedShares(): Record<string, number> {
  const english = [...keysIn(join(FOLDER, 'en'))];
  const translations = readdirSync(FOLDER, { withFileTypes: true }).filter((entry) => entry.isDirectory() && entry.name !== 'en');
  return Object.fromEntries(
    translations.map(({ name }) => {
      const translated = keysIn(join(FOLDER, name));
      return [name, english.filter((key) => translated.has(key)).length / english.length];
    }),
  );
}
