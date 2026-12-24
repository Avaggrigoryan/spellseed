import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { codeWords, decode } from '../../src/review/letters.ts';
import { editBetween, indexNeighbours } from '../../src/review/neighbours.ts';
import { distance } from './helpers.ts';

describe('codeWords', () => {
  test('gives every code point one unit, also outside the BMP', () => {
    const { coded } = codeWords(['ab', '𞤀𞤣𞤤', 'ẹ\u0301']);
    expect(coded.map((w) => w.length)).toEqual([2, 3, 2]);
  });

  test('can be undone for any text', async () => {
    await fc.assert(
      fc.property(fc.array(fc.string({ unit: 'binary' })), (words) => {
        const { coded, letters } = codeWords(words);
        expect(coded.map((w) => decode(w, letters))).toEqual(words);
      }),
    );
  });

  test('never shows an accent without its letter', () => {
    const { coded, letters } = codeWords(['विधान', 'bọ\u0300n']);
    expect(decode(coded[0]!, letters, 1, 2)).toBe('वि');
    expect(decode(coded[0]!, letters, 2, 3)).toBe('धा');
    expect(decode(coded[1]!, letters, 1, 2)).toBe('ọ\u0300');
  });
});

describe('editBetween', () => {
  test.each([
    ['kitap', 'kitpa', { at: 3, from: 'ap', to: 'pa' }],
    ['kitap', 'kitp', { at: 3, from: 'a', to: '' }],
    ['kitap', 'kittap', { at: 3, from: '', to: 't' }],
    ['kitap', 'kitop', { at: 3, from: 'a', to: 'o' }],
    ['a', '', { at: 0, from: 'a', to: '' }],
  ])('%s to %s', (a, b, edit) => {
    expect(editBetween(a, b)).toEqual(edit);
  });

  test.each([
    ['kitap', 'kitap'],
    ['kitap', 'tikap'],
    ['abc', 'cab'],
    ['kitap', 'kita𐐷'],
    ['ev', 'evler'],
  ])('%s and %s are not one edit apart', (a, b) => {
    expect(editBetween(a, b)).toBeNull();
  });
});

describe('indexNeighbours', () => {
  const found = (words: string[], counts: number[], word: string, minCount: number): string[] => {
    const out: string[] = [];
    indexNeighbours(words, counts, words.map((_, i) => i)).each(word, minCount, (id) => out.push(words[id]!));
    return out.sort();
  };

  test('finds exactly the words one edit away, each once', async () => {
    // Few letters and short words make neighbours, doubled letters and repeated deletions common.
    const word = fc.string({ unit: fc.constantFrom('a', 'b', 'c'), maxLength: 6 });
    await fc.assert(
      fc.property(fc.uniqueArray(word, { maxLength: 40 }), word, (words, asked) => {
        const expected = words.filter((w) => distance([...w], [...asked]) === 1).sort();
        expect(found(words, words.map(() => 1), asked, 1)).toEqual(expected);
      }),
      { numRuns: 500 },
    );
  });

  test('leaves out words that are not frequent enough', () => {
    expect(found(['cat', 'cot', 'cut'], [5, 40, 41], 'cit', 41)).toEqual(['cut']);
    expect(found(['cat', 'cot', 'cut'], [5, 40, 41], 'cit', 40)).toEqual(['cot', 'cut']);
  });

  test('takes no notice of runs too long to be words', () => {
    const long = 'a'.repeat(100_000);
    expect(found([long, 'aa'], [1, 1], long, 1)).toEqual([]);
    expect(found([long, 'aa'], [1, 1], 'a', 1)).toEqual(['aa']);
  });
});
