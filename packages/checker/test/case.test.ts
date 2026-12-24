import { createEngine } from '@spellseed/engine';
import { describe, expect, it } from 'vitest';
import { createChecker } from '../src/index.ts';

/** Every character of the basic plane that could have a capital. The big East Asian blocks have none and are left out. */
const CHARACTERS = Array.from({ length: 0xffff }, (_, code) => String.fromCharCode(code)).filter((char) =>
  /[\p{L}\p{M}\p{N}\p{S}]/u.test(char) && !/[\p{Script=Han}\p{Script=Hangul}\p{Script=Yi}]/u.test(char));

/**
 * Finds out for every character which one Hunspell takes for its small letter and its capital, and compares.
 * Each dictionary holds the characters whose code has a certain bit set, or not set. Together the answers spell
 * out the code of the partner, so any wrong partner shows up in at least one of them.
 */
async function differences(lang: string, bits: number[]): Promise<string[]> {
  const found = new Set<string>();
  for (const bit of bits) {
    for (const value of [0, 1]) {
      const words = CHARACTERS.filter((char) => ((char.charCodeAt(0) >> bit) & 1) === value).flatMap((char) => [`${char}bb`, `bb${char}`]);
      const aff = `SET UTF-8\n${lang}FLAG num\nBREAK 0\n`;
      const dic = [words.length, ...words, ''].join('\n');
      const engine = await createEngine(aff, dic);
      const checker = createChecker(aff, dic);
      for (const char of CHARACTERS) {
        for (const word of [`${char}bb`, `${char}BB`, `BB${char}`]) {
          if (engine.check(word) !== checker.check(word)) found.add(`U+${char.charCodeAt(0).toString(16)} ${char}`);
        }
      }
      engine.dispose();
    }
  }
  return [...found];
}

describe('capitals and small letters', () => {
  it('pair up as in Hunspell', { timeout: 60_000 }, async () => {
    expect(CHARACTERS.length).toBeGreaterThan(10_000);
    expect(await differences('', Array.from({ length: 16 }, (_, bit) => bit))).toEqual([]);
  });

  it('pair up as in Hunspell under Turkic casing', { timeout: 60_000 }, async () => {
    // Only i and ı change, and they differ in these bits.
    expect(await differences('LANG tr_TR\n', [0, 3, 4, 8])).toEqual([]);
  });
});
