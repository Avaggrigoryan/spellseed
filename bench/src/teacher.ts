import { readFileSync } from 'node:fs';
import {
  bulkAdvice, derivePattern, findCandidates, formsOf, makeId, rowsToCheck, type Pattern, type PatternMember,
} from '@spellseed/core';
import type { Ground } from './grow.ts';
import type { Judgement } from './judge.ts';

export interface TaughtWord {
  word: string;
  forms: string[];
}

/** The words to teach, chosen before the first measurement. See bench/src/choose-taught.ts for the rule. */
export const taught = JSON.parse(readFileSync(new URL('../taught.json', import.meta.url), 'utf8')) as Record<string, TaughtWord[]>;

/** Rows looked at before asking again whether the rest may be accepted together. */
const ROWS_AT_A_TIME = 12;
const MOST_ROWS = 36;

export interface Lesson {
  patterns: Pattern[];
  /** Rows the teacher looked at one by one. */
  rows: number;
  /** Single forms crossed out in rows that were otherwise right. */
  crossedOut: number;
  /** Words accepted together at the end, unseen. */
  bulk: number;
}

/**
 * Somebody writes down a word with its forms and then checks the rows the program proposes. A row is
 * right when the judge accepts the word; forms the judge does not accept are crossed out. As soon as
 * the program offers to accept the good remaining rows together, the teacher does so and stops.
 */
export function teach(ground: Ground, words: readonly TaughtWord[], judge: Judgement): Lesson {
  const { lexicon, project } = ground;
  const { casing } = project.language;
  const lesson: Lesson = { patterns: [], rows: 0, crossedOut: 0, bulk: 0 };
  for (const { word, forms } of words) {
    const draft = derivePattern(word, forms);
    const pattern: Pattern = { ...draft, id: makeId(draft.name, new Set(lesson.patterns.map(({ id }) => id))) };
    lesson.patterns.push(pattern);
    for (let checked = 0; checked < MOST_ROWS; ) {
      const rows = rowsToCheck(findCandidates(pattern, lexicon, { casing }), ROWS_AT_A_TIME);
      if (rows.length === 0) break;
      for (const { word: candidate } of rows) {
        const member = judged(pattern, candidate, judge);
        pattern.members.push(member);
        lesson.crossedOut += member.except.length;
      }
      checked += rows.length;
      lesson.rows += rows.length;
      const advice = bulkAdvice(pattern, findCandidates(pattern, lexicon, { casing }));
      if (!advice) continue;
      for (const other of advice.words) pattern.members.push({ word: other, verdict: 'yes', except: [], via: 'bulk' });
      lesson.bulk += advice.words.length;
      break;
    }
  }
  return lesson;
}

function judged(pattern: Pattern, word: string, judge: Judgement): PatternMember {
  const except = formsOf(pattern, word).flatMap((form, op) => (form !== null && !judge(form) ? [op] : []));
  const belongs = judge(word) && except.length < pattern.ops.length;
  return belongs ? { word, verdict: 'yes', except } : { word, verdict: 'no', except: [] };
}
