import { expect, test } from 'vitest';
import { defaultLanguage, tokenize } from '@spellseed/core';
import { world } from '../../packages/core/test/measure/simulation.ts';
import { putIn } from '../src/grow.ts';
import { plantMistakes } from '../src/mistakes.ts';

const language = defaultLanguage('qaa');
const lines: string[] = [];
const words = world({ vocabulary: 3000, zipf: 1 }).write(20_000, 1);
for (let i = 0; i < words.length; i += 10) lines.push(`${words.slice(i, i + 10).join(' ')}.`);
const text = lines.join('\n');
const { lexicon } = putIn([text], language);
const wordsOf = (from: string): string[] => [...tokenize(from, language)].map(({ word }) => word);

test.each([0.01, 0.03])('plants about %f mistakes per word, and changes nothing else', (rate) => {
  const planted = plantMistakes(text, lexicon, language, rate, 1);
  const [before, after] = [wordsOf(text), wordsOf(planted.text)];
  expect(after.length).toBe(before.length);
  const wrong = after.filter((word, i) => word !== before[i]);
  expect(wrong.length).toBe(planted.changed);
  // A habit is planted as a whole, so the last one may go a little beyond the wanted number.
  expect(planted.changed).toBeGreaterThanOrEqual(rate * before.length);
  expect(planted.changed).toBeLessThan(rate * before.length * 1.5);
  expect(new Set(wrong)).toEqual(new Set([...planted.slips, ...planted.habits]));
});

test('no planted mistake is a word of the text, and habits come back', () => {
  const { text: spoilt, slips, habits } = plantMistakes(text, lexicon, language, 0.03, 1);
  expect([...slips, ...habits].filter((word) => lexicon.byKey.has(word))).toEqual([]);
  expect(slips.filter((word) => habits.includes(word))).toEqual([]);
  const counts = new Map<string, number>();
  for (const word of wordsOf(spoilt)) counts.set(word, (counts.get(word) ?? 0) + 1);
  const average = (of: string[]): number => of.reduce((sum, word) => sum + counts.get(word)!, 0) / of.length;
  expect(average(habits)).toBeGreaterThan(3);
  expect(average(slips)).toBeLessThan(1.5);
});

test('the same seed gives the same text', () => {
  expect(plantMistakes(text, lexicon, language, 0.01, 1)).toEqual(plantMistakes(text, lexicon, language, 0.01, 1));
  expect(plantMistakes(text, lexicon, language, 0.01, 2).text).not.toBe(plantMistakes(text, lexicon, language, 0.01, 1).text);
});

test('leaves out mistakes that make another word of the text, however many there are', () => {
  // With three letters and nearly all words of four, a changed letter almost always gives another word.
  const letters = ['a', 'b', 'c'];
  const all = letters.flatMap((a) => letters.flatMap((b) => letters.flatMap((c) => letters.map((d) => a + b + c + d))));
  const dense = `${[...all, ...all, ...all].join(' ')}.`;
  const ground = putIn([dense], language);
  const { slips, habits, changed } = plantMistakes(dense, ground.lexicon, language, 0.2, 1);
  expect(changed).toBeGreaterThan(20);
  expect([...slips, ...habits].filter((word) => all.includes(word))).toEqual([]);
});
