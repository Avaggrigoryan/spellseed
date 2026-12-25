import { describe, expect, test } from 'vitest';
import { passagesOf, rangeOf, sampleOf, shuffled, type CountedSentence } from '../src/chance.ts';

const sentences = (count: number, words: number, document = 0): CountedSentence[] =>
  Array.from({ length: count }, (_, i) => ({ text: `${document}.${i}`, document, words }));

test('shuffled gives another order of the same things, and the same order for the same seed', () => {
  const items = Array.from({ length: 50 }, (_, i) => i);
  const once = shuffled(items, 1);
  expect(once).not.toEqual(items);
  expect([...once].sort((a, b) => a - b)).toEqual(items);
  expect(shuffled(items, 1)).toEqual(once);
  expect(shuffled(items, 2)).not.toEqual(once);
});

test('passages have about 500 words and never go from one document into the next', () => {
  const passages = passagesOf([...sentences(60, 20, 0), ...sentences(10, 20, 1)]);
  expect(passages.map((passage) => passage.length)).toEqual([25, 25, 10, 10]);
  for (const passage of passages) expect(new Set(passage.map(({ document }) => document)).size).toBe(1);
});

test('a sample has the wanted number of words, up to one sentence more', () => {
  const passages = passagesOf(sentences(1000, 7));
  for (const words of [100, 1000, 3000]) {
    const taken = sampleOf(passages, words, 3).reduce((sum, sentence) => sum + sentence.words, 0);
    expect(taken).toBeGreaterThanOrEqual(words);
    expect(taken).toBeLessThan(words + 7);
  }
  expect(sampleOf(passages, 1000, 1)).not.toEqual(sampleOf(passages, 1000, 2));
});

describe('rangeOf', () => {
  test('is as wide as statistics says', () => {
    // 400 passages of 100 words, each known completely or not at all: the standard error is 0.5 / 20.
    const passages = Array.from({ length: 400 }, (_, i) => ({ known: i % 2 === 0 ? 100 : 0, words: 100 }));
    const { low, high } = rangeOf(passages);
    expect(low).toBeGreaterThan(0.5 - 1.96 * 0.025 - 0.01);
    expect(low).toBeLessThan(0.5 - 1.96 * 0.025 + 0.01);
    expect(high).toBeGreaterThan(0.5 + 1.96 * 0.025 - 0.01);
    expect(high).toBeLessThan(0.5 + 1.96 * 0.025 + 0.01);
  });

  test('is a single point when all passages are alike', () => {
    expect(rangeOf(Array.from({ length: 30 }, () => ({ known: 8, words: 10 })))).toEqual({ low: 0.8, high: 0.8 });
  });
});
