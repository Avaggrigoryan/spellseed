import { isAccepted } from './check.ts';
import { parse } from './parse.ts';
import { createSuggester, type Suggester } from './suggest.ts';
import type { Checker } from './types.ts';

export type * from './types.ts';
export { unsupportedDirectives } from './subset.ts';

/**
 * Opens a dictionary written by Spellseed. Directives outside that subset are skipped without a word,
 * so ask `unsupportedDirectives` first when the files come from somewhere else.
 */
export function createChecker(aff: string, dic: string): Checker {
  const dictionary = parse(aff, dic);
  let suggester: Suggester | undefined;
  return {
    check: (word) => isAccepted(dictionary, word),
    suggest: (word, max = 8) => (suggester ??= createSuggester(dictionary))(word, max),
  };
}
