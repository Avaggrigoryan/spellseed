import { expect, test } from 'vitest';
import { makeLanguage } from '../../src/example/index.ts';
import { plantMistakes } from '../../src/example/mistakes.ts';
import { seededRandom } from '../../src/util.ts';

const { sources, truth } = makeLanguage(1);
const right = new Set([...truth.words].map((word) => word.toLowerCase()));

/** Plants mistakes into copies of clean texts, so that the texts themselves can be compared. */
function plant(seed: number, valid: ReadonlySet<string>) {
  const texts = sources.map(({ genre }) => ({ genre, text: CLEAN }));
  return plantMistakes(texts, valid, seededRandom(seed), 'Skolu Soremen');
}

const CLEAN = Array.from(
  { length: 8 },
  () =>
    'Sena mirat talanoshi oru velka. Tomi sirana lepu, hevi sirana teru. Kuma velkani dorat, miratna sole. ' +
    'Buruŋan kestano rivani kuseluno talanoka hevinöke shurinö papiri hamöri kokora vashkanolu koselashi.',
).join('\n');

test('a slip that happens to give another word is no mistake', () => {
  const free = plant(5, right).filter(({ kind }) => kind === 'typo');
  // The same slips again, but now half of them are words of the language.
  const words = free.slice(2).filter((_, i) => i % 2 === 0).map(({ wrong }) => wrong);
  expect(words.length).toBeGreaterThan(10);
  const careful = plant(5, new Set([...right, ...words])).map(({ wrong }) => wrong);
  expect(careful.filter((wrong) => words.includes(wrong))).toEqual([]);
  expect(careful.length).toBeGreaterThanOrEqual(free.length);
});

test('no spelling is planted twice', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const wrong = plant(seed, right).filter(({ kind }) => kind !== 'apostrophe').map((mistake) => mistake.wrong);
    expect(new Set(wrong).size).toBe(wrong.length);
  }
});
