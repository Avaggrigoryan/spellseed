import type { WordState } from '@spellseed/core';
import type { View } from './view.ts';

/** The few numbers that several screens show. */
export interface Overview {
  /** Words of running text. */
  textWords: number;
  distinctWords: number;
  /** Share of the running text that the dictionary knows, 0 to 1. Words that were refused are left out. */
  known: number;
  /** Distinct words by state. */
  states: Record<WordState, number>;
}

export function overview({ lexicon, states, coverage }: View): Overview {
  const counts: Record<WordState, number> = { yes: 0, no: 0, later: 0, auto: 0, open: 0 };
  for (const state of states) counts[state]++;
  return { textWords: lexicon.totalTokens, distinctWords: lexicon.entries.length, known: coverage.running, states: counts };
}
