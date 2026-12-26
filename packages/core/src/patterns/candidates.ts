import { decisionOf, refusedBy } from '../review/spelling.ts';
import type { Lexicon, Pattern, PatternCandidate, Project, WordState } from '../types.ts';
import { compareWords, lowerCase, type Casing } from '../util.ts';
import { learn, type Answer } from './model.ts';
import { formsOf } from './ops.ts';

export interface CandidateOptions {
  /** `language.casing`. Default "default". */
  casing?: Casing;
  /** From `wordStates`. Words the user rejected are neither offered nor taken as evidence. */
  states?: readonly WordState[];
  /** With these a word is offered in the capitals that somebody said yes to, whatever others the texts have, and without refused forms. */
  decisions?: Project['decisions'];
  /** At most this many, best first. Default: all. */
  limit?: number;
}

/**
 * Words that behave like the pattern's example, most promising first. Each has at least one form in the text
 * besides itself, and none has been answered yet. The score is the estimated chance (0 to 1) that the word
 * belongs to the pattern and all its forms are right; it takes in every answer given so far. Words that were
 * accepted together, without looking, are no answers: they would only confirm the guesses that let them in.
 */
export function findCandidates(
  pattern: Pick<Pattern, 'ops' | 'members'>,
  lexicon: Lexicon,
  options: CandidateOptions = {},
): PatternCandidate[] {
  const { casing = 'default', states, decisions = new Map(), limit = Infinity } = options;
  const { entries } = lexicon;
  const said = { decisions, language: { casing } };
  const isRefused = refusedBy(said);
  const answers = answersOf(pattern.members.filter(({ via }) => via !== 'bulk'), lexicon, casing);
  const known = answersOf(pattern.members, lexicon, casing);
  const { rows, forms: found, scores } = learn(pattern.ops, lexicon, casing, answers, refusedEntries(states));

  const order: number[] = [];
  rows.forEach((id, row) => {
    if (!known.has(id)) order.push(row);
  });
  order.sort((a, b) => {
    const x = entries[rows[a]!]!;
    const y = entries[rows[b]!]!;
    return scores[b]! - scores[a]! || y.count - x.count || compareWords(x.word, y.word);
  });
  return order.slice(0, limit).map((row) => {
    const entry = entries[rows[row]!]!;
    const decision = decisionOf(entry, said);
    const word = decision?.verdict === 'yes' ? decision.word : entry.word;
    const forms = formsOf(pattern, word).map((form) => (form !== null && isRefused(form) ? null : form));
    const seen = forms.filter((form, i): form is string => form !== null && found[row * forms.length + i]! >= 0);
    return { word, seen, forms, score: scores[row]! };
  });
}

function answersOf(members: Pattern['members'], lexicon: Lexicon, casing: Casing): Map<number, Answer> {
  const answers = new Map<number, Answer>();
  for (const { word, verdict, except } of members) {
    const id = lexicon.byKey.get(lowerCase(word, casing));
    if (id !== undefined) answers.set(id, { right: verdict === 'yes', except });
  }
  return answers;
}

export function refusedEntries(states: readonly WordState[] | undefined): Uint8Array | null {
  return states?.includes('no') ? Uint8Array.from(states, (state) => Number(state === 'no')) : null;
}

/** So many rows have to be looked at, and such a share of them be right, before the rest may go through unseen. */
export const ENOUGH_CHECKED = 12;
export const ENOUGH_RIGHT = 0.9;
/** Nobody will look at these words one by one, so only the likeliest go through; higher gains nothing more. */
export const BULK_SCORE = 0.8;

export interface BulkAdvice {
  /** Rows the user looked at one by one, and how many of them were right in every form. */
  checked: number;
  right: number;
  /** The words that may be accepted together, best first. */
  words: string[];
}

/**
 * Whether the remaining good candidates may be accepted together, as members with `via: 'bulk'`.
 * Null when too few rows were checked, too many were wrong, or nothing good is left.
 */
export function bulkAdvice(
  pattern: Pick<Pattern, 'members'>,
  candidates: readonly PatternCandidate[],
): BulkAdvice | null {
  const looked = pattern.members.filter((member) => member.via !== 'bulk');
  const right = looked.filter((member) => member.verdict === 'yes' && member.except.length === 0).length;
  if (looked.length < ENOUGH_CHECKED || right < looked.length * ENOUGH_RIGHT) return null;
  const known = new Set(pattern.members.map((member) => member.word));
  const words = candidates.filter((c) => c.score >= BULK_SCORE && !known.has(c.word)).map((c) => c.word);
  return words.length === 0 ? null : { checked: looked.length, right, words };
}

/** Rows this unsure teach the most, whichever way the answer goes. */
const MOST_TELLING = 0.4;

/**
 * Which candidates to put before the user next. The best ones alone would only confirm what the text already
 * says, so every other row is one the program is unsure about: those answers improve all the rest.
 */
export function rowsToCheck(candidates: readonly PatternCandidate[], count: number): PatternCandidate[] {
  const best = [...candidates];
  const unsure = candidates
    .slice(0, 80)
    .sort((a, b) => Math.abs(a.score - MOST_TELLING) - Math.abs(b.score - MOST_TELLING));
  const chosen = new Set<PatternCandidate>();
  while (chosen.size < Math.min(count, candidates.length)) {
    const from = chosen.size % 2 === 0 ? best : unsure;
    const next = from.shift();
    if (next) chosen.add(next);
    else break;
  }
  return [...chosen];
}
