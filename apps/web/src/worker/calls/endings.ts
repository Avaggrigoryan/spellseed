import type { CallTable } from '../context.ts';
import { formRow, patternFacts, patternRows, relativesOf, starters, suggestions, type RowsQuestion } from '../endings.ts';

/** What the worker does for the place "Endings". */
export const endingCalls = {
  patternFacts: ({ project, view }) => patternFacts(project, view),
  patternRows: ({ project, view }, question: RowsQuestion) => patternRows(project, view, question),
  formRow: ({ project, view }, { id, word }: { id: string; word: string }) => formRow(project, view, id, word),
  relatives: ({ project, view }, { word, count }: { word: string; count: number }) => relativesOf(project, view, word, count),
  starters: ({ project, view }, { count }: { count: number }) => starters(project, view, count),
  suggestions: ({ project, view }) => suggestions(project, view),
} satisfies CallTable;
