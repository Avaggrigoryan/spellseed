/** The simulated people: one who answers questions, one who teaches endings. */
import { describe, expect, test } from 'vitest';
import { defaultLanguage, reviewQueue, wordStates } from '@spellseed/core';
import { EVERYTHING, putIn, writeDictionary } from '../src/grow.ts';
import { review } from '../src/reviewer.ts';
import { teach } from '../src/teacher.ts';

const language = defaultLanguage('qaa');
const stems = ['talu', 'rimo', 'kape', 'senu', 'dovi', 'mela', 'hupo', 'ganu', 'zilo', 'beka', 'nomi', 'pasu', 'lodu', 'feri', 'wako', 'tumi', 'ropa', 'silu'];
const words = [...stems, ...stems.map((stem) => `${stem}r`), ...stems.map((stem) => `${stem}ken`), 'gluxx', 'brazz', 'talo'];
const text = `${words.join(' ')}.`;
const right = new Set([...stems.flatMap((stem) => [stem, `${stem}r`, `${stem}ken`])].filter((word) => word !== 'silur'));
const judge = (word: string): boolean => right.has(word);

describe('review', () => {
  const ground = putIn([text], language);

  test('answers the first questions, in the order in which the program asks them', () => {
    const states = wordStates(ground.project, ground.lexicon, ground.suspicions);
    const first = reviewQueue(ground.lexicon, ground.suspicions, states, 'useful').slice(0, 10).map((id) => ground.lexicon.entries[id]!.word);
    const { decisions, yes, no } = review(ground, judge, 10);
    expect([...decisions.keys()]).toEqual(first);
    expect(yes + no).toBe(10);
    for (const { word, verdict } of decisions.values()) expect(verdict).toBe(judge(word) ? 'yes' : 'no');
  });

  test('goes on where the last review stopped, and ends when nothing is left', () => {
    const before = review(ground, judge, 20);
    const after = review(ground, judge, 1000, before);
    expect(after.yes + after.no).toBe(words.length - 20);
    expect(after.decisions.size).toBe(words.length);
    const { check } = writeDictionary(ground, after);
    expect(words.filter(check).sort()).toEqual([...right].filter((word) => words.includes(word)).sort());
  });
});

test('teach gives a lesson, lets the judge correct every row, and counts the work', () => {
  const ground = putIn([text], language);
  const { patterns, rows, crossedOut } = teach(ground, [{ word: 'talu', forms: ['talur', 'taluken'] }], judge);
  const [pattern] = patterns;
  expect(rows).toBeGreaterThan(5);
  const checked = pattern!.members.filter(({ via }) => via !== 'bulk' && via !== 'taught');
  expect(checked.length).toBeGreaterThanOrEqual(rows);
  const { check } = writeDictionary(ground, { patterns });
  // "silur" is wrong and was seen by the judge only if its row was among the ones looked at.
  const silu = pattern!.members.find(({ word }) => word === 'silu');
  if (silu && silu.via !== 'bulk') {
    expect(silu.except).toHaveLength(1);
    expect(check('silur')).toBe(false);
  }
  expect(crossedOut).toBe(pattern!.members.reduce((sum, { except }) => sum + except.length, 0));
  expect(check('talur') && check('rimoken')).toBe(true);
});

test('the simplest alternative accepts every word, the automatic rule none that was seen once', () => {
  const ground = putIn([text], language);
  expect(words.every(writeDictionary(ground, EVERYTHING).check)).toBe(true);
  expect(words.some(writeDictionary(ground).check)).toBe(false);
});
