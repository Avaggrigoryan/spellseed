import type { CallTable } from '../context.ts';
import { cardFor, nextCards, similarTo } from '../word-cards.ts';
import { seenTwice } from '../seen-twice.ts';
import { wordRows, wordsFound, type RowQuery } from '../word-rows.ts';

/** What the worker does for the place "Words". */
export const wordCalls = {
  nextWords: ({ project, view }, { which, skip, count }: { which: 'open' | 'later'; skip: string[]; count: number }) =>
    nextCards(project, view, which, skip, count),
  wordCard: ({ project, view }, { word }: { word: string }) => cardFor(project, view, word),
  similarWords: ({ project, view }, { word }: { word: string }) => similarTo(project, view, word),
  seenTwice: ({ project, view }) => seenTwice(project, view),
  wordRows: ({ project, view }, { query, from, count }: { query: RowQuery; from: number; count: number }) =>
    wordRows(project, view, query, from, count),
  wordsFound: ({ project, view }, { query }: { query: RowQuery }) => wordsFound(project, view, query),
} satisfies CallTable;
