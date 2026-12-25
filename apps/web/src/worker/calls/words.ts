import type { CallTable } from '../context.ts';
import { cardFor, nextCards } from '../word-cards.ts';
import { seenTwice } from '../seen-twice.ts';
import { wordRows, wordsFound, type RowQuery } from '../word-rows.ts';

/** What the worker does for the place "Words". */
export const wordCalls = {
  nextWords: ({ project, view }, { which, skip, count }: { which: 'open' | 'later'; skip: string[]; count: number }) =>
    nextCards(project, view, which, skip, count),
  wordCard: ({ project, view }, { word, isRow }: { word: string; isRow?: boolean }) => cardFor(project, view, word, isRow),
  seenTwice: ({ project, view }) => seenTwice(project, view),
  wordRows: ({ project, view }, { query, from, count, chosen }: { query: RowQuery; from: number; count: number; chosen: string[] }) =>
    wordRows(project, view, query, from, count, chosen),
  wordsFound: ({ project, view }, { query }: { query: RowQuery }) => wordsFound(project, view, query),
} satisfies CallTable;
