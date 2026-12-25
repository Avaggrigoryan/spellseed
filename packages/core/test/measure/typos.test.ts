import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { typoMaker, typosCaught } from '../../src/measure/typos.ts';
import { seededRandom, type Casing } from '../../src/util.ts';
import { distance } from '../review/helpers.ts';

const text = (...words: string[]) => words.map((word) => ({ word, key: word.toLowerCase(), count: 1 }));
const slips = (word: string, alphabet: string[], casing: Casing = 'default', count = 400): Set<string | null> => {
  const misspell = typoMaker(text(...alphabet), casing, seededRandom(1));
  return new Set(Array.from({ length: count }, () => misspell(word)));
};

describe('typoMaker', () => {
  test('makes all four kinds of mistake with the letters of the text', () => {
    const made = slips('kitap', ['xxxx']);
    for (const wrong of ['ktiap', 'kitp', 'kitxap', 'kxtap']) expect(made).toContain(wrong);
  });

  test('is always exactly one edit away', async () => {
    // The small letter 𞤢 of the Adlam script takes two UTF-16 units.
    const word = fc.string({ unit: fc.constantFrom('a', 'b', 'ç', '𞤢', "'"), maxLength: 9 });
    await fc.assert(
      fc.property(word, fc.integer(), (right, seed) => {
        const wrong = typoMaker(text('abaç', '𞤢𞤢'), 'default', seededRandom(seed))(right);
        const letters = [...right].filter((c) => c !== "'").length;
        if (wrong === null) expect(letters).toBeLessThan(4);
        else expect(distance([...right], [...wrong])).toBe(1);
      }),
      { numRuns: 2000 },
    );
  });

  test('keeps the capital of a name in front', () => {
    for (const wrong of slips('Paris', ['paris'])) expect(wrong).toMatch(/^\p{Lu}\p{Ll}+$/u);
    for (const wrong of slips('İzmir', ['izmir'], 'turkic')) expect(wrong).toMatch(/^\p{Lu}\p{Ll}+$/u);
  });

  test('can get an accent wrong and leave the letter alone', () => {
    const made = slips('bọ\u0300ọ\u0301li', ['ọ\u0300', 'ọ\u0301']);
    expect(made).toContain('bọọ\u0301li');
    expect(made).toContain('bọ\u0301ọ\u0301li');
  });

  test('leaves short words, apostrophes and hyphens alone', () => {
    expect([...slips('ev-e', ['ev'])]).toEqual([null]);
    for (const wrong of slips("Van'da", ['x'])) expect(wrong).toContain("'");
  });
});

describe('typosCaught', () => {
  const known = text('kitap', 'masa', 'kalem', 'defter');

  test('a checker that knows just these words catches everything, one that accepts all nothing', () => {
    const list = new Set(known.map((w) => w.word));
    expect(typosCaught(known, known, (w) => list.has(w), 'default', 1)).toBe(1);
    expect(typosCaught(known, known, () => true, 'default', 1)).toBe(0);
  });

  test('counts a mistake that is another word as missed', () => {
    // One slip in "aaaa" with only the letter a gives aaa or aaaaa, half of the time each.
    const only = text('aaaa');
    expect(typosCaught(only, only, (w) => w === 'aaa', 'default', 1)).toBeCloseTo(0.5, 1);
  });

  test('frequent words count more', () => {
    const uneven = [
      { word: 'aaaa', key: 'aaaa', count: 9 },
      { word: 'bbbb', key: 'bbbb', count: 1 },
    ];
    const letters = text('c');
    expect(typosCaught(uneven, letters, (w) => w.includes('b'), 'default', 1)).toBeCloseTo(0.9, 1);
  });

  test('tries as often as it says where accents are characters of their own', () => {
    // "ẹ̀tọ́" has five characters but only three letters. Drawing it would be a try for nothing.
    const accented = [{ word: 'ẹ̀tọ́', key: 'ẹ̀tọ́', count: 1000 }, ...text('lẹ́tà', 'gbogbo')];
    let tries = 0;
    typosCaught(accented, accented, () => Boolean(++tries), 'default', 1);
    expect(tries).toBeGreaterThan(9900);
  });

  test('an empty dictionary earns nothing', () => {
    expect(typosCaught([], known, () => false, 'default', 1)).toBe(0);
  });
});
