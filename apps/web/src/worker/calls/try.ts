import { capitalized, decisionAbout, passingSpellings, shapeOf, wordKey } from '@spellseed/core';
import type { CallTable, Context } from '../context.ts';
import { askHunspell } from '../engine.ts';

/** A word that is not in the list, looked up. */
export interface LookedUp {
  /** Words from the list that look like it, the most likely one first. */
  similar: string[];
  /** Spellings that could go into the list so that the word passes, the likeliest one first. None for a word that is too long. */
  spellings: string[];
  /** Somebody said no to this word before. */
  refused: boolean;
}

/** Hunspell does not look at anything longer. In bytes of UTF-8. */
const LONGEST_WORD = 299;

/** What the worker does for the place "Try it". */
export const tryCalls = {
  /** For each word whether real Hunspell accepts it with the dictionary as it is now. */
  checkWords: ({ view }, { words }: { words: string[] }) =>
    askHunspell(view.compiled, (hunspell) => words.map((word) => hunspell.check(word))),

  lookUp: async ({ project, view }, { word, sentenceStart }: { word: string; sentenceStart: boolean }): Promise<LookedUp> => {
    const passing = passingSpellings(word, project.language.casing);
    const fits = new TextEncoder().encode(word).length <= LONGEST_WORD;
    return {
      similar: fits ? await askHunspell(view.compiled, (hunspell) => hunspell.suggest(word)) : [],
      spellings: fits ? likeliestFirst(passing, word, sentenceStart, { project, view }) : [],
      refused: decisionAbout(word, passing, project)?.verdict === 'no',
    };
  },

  /** Works out the report card, unless the project has one that is still true. null when there is no running text. */
  measure: async ({ view, progress }) => {
    const steps = [() => view.lexicon, () => view.states, () => view.compiled, () => view.report] as const;
    for (const [index, step] of steps.entries()) {
      await progress(index, steps.length);
      step();
    }
    return view.report;
  },
} satisfies CallTable;

/**
 * "Kitabu" may be a name or stand at the beginning of a sentence. The user's texts know best; otherwise a capital
 * counts only where nothing but the word itself asks for it.
 */
function likeliestFirst(passing: string[], word: string, sentenceStart: boolean, { project, view }: Pick<Context, 'project' | 'view'>): string[] {
  const { casing } = project.language;
  const { entries, byKey } = view.lexicon;
  const inTexts = entries[byKey.get(wordKey(word, casing)) ?? -1]?.word;
  // Of a word in capitals there are three: "KITABU", "kitabu" and "Kitabu".
  const [, small = word, title] = passing;
  if (shapeOf(word, casing) === 'mixed' && inTexts !== small) {
    // "UThandi" can begin a sentence with "uThandi", where people write names like that. Nobody means "whatsApp".
    const hasSuchNames = entries.some((other) => shapeOf(other.word, casing) === 'mixed' && other.word !== capitalized(other.word, casing));
    return sentenceStart && hasSuchNames ? passing : [word];
  }
  const likely = inTexts ?? (sentenceStart || title !== undefined ? small : word);
  return [...new Set([...(passing.includes(likely) ? [likely] : []), ...passing])];
}
