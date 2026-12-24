import { createEngine } from '@spellseed/engine';
import { expect } from 'vitest';
import { createChecker } from '../src/index.ts';

/** Joins the lines of both files and writes the count that a word list begins with. */
export function files(aff: string[], words: string[]): [aff: string, dic: string] {
  return [['SET UTF-8', 'FLAG num', ...aff, ''].join('\n'), [words.length, ...words, ''].join('\n')];
}

/** The words among `asked` that are accepted. Fails when the checker and Hunspell have different answers. */
export async function acceptedOf(aff: string[], words: string[], asked: string[]): Promise<string[]> {
  const dictionary = files(aff, words);
  const engine = await createEngine(...dictionary);
  const checker = createChecker(...dictionary);
  const real = asked.filter((word) => engine.check(word));
  engine.dispose();
  expect(asked.filter((word) => checker.check(word)), 'the checker, compared with Hunspell').toEqual(real);
  return real;
}
