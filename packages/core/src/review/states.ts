import type { Decision, Lexicon, Project, Suspicion, WordState } from '../types.ts';
import { compareWords } from '../util.ts';
import { decisionAbout, settlingSpellings } from './spelling.ts';

/** What the project currently says about every lexicon entry, by entry id. */
export function wordStates(project: Project, lexicon: Lexicon, suspicions: readonly Suspicion[]): WordState[] {
  return lexicon.entries.map((entry) => wordState(project, lexicon, suspicions, entry.id));
}

/**
 * The state of a single entry. After one decision this is all that has to be worked out again. A decision always beats
 * the automatic rule.
 */
export function wordState(project: Project, lexicon: Lexicon, suspicions: readonly Suspicion[], id: number): WordState {
  const entry = lexicon.entries[id]!;
  const { decisions, review, language } = project;
  if (decisions.size > 0) {
    const said = decisionAbout(entry.word, settlingSpellings(entry, language.casing), project);
    if (said) return said.verdict;
  }
  const quiet = (suspicions[id]?.score ?? 0) <= review.autoMaxSuspicion;
  return review.autoAccept && entry.count >= review.autoMinCount && quiet ? 'auto' : 'open';
}

/**
 * Every word that goes into the dictionary by itself, sorted: all words decided with yes, also
 * those that occur in no text, then what the automatic rule accepted and, if the project says so,
 * what nobody has looked at. Words put off until later were looked at, so they stay out.
 * Forms made by patterns are not included.
 */
export function includedWords(project: Project, lexicon: Lexicon, states: readonly WordState[]): { word: string; noSuggest: boolean }[] {
  const { decisions, review, language } = project;
  const included = new Map<string, boolean>();
  for (const { word, verdict, noSuggest } of decisions.values()) {
    if (verdict === 'yes') included.set(word, noSuggest === true);
  }
  for (const entry of lexicon.entries) {
    const state = states[entry.id];
    // A yes is normally there already, in the spelling the user chose.
    const settled = state === 'yes' && settlingSpellings(entry, language.casing).some((s) => included.has(s));
    if ((state === 'yes' && !settled) || state === 'auto' || (state === 'open' && review.includeOpen)) {
      if (!included.has(entry.word)) included.set(entry.word, false);
    }
  }
  return Array.from(included, ([word, noSuggest]) => ({ word, noSuggest })).sort((a, b) => compareWords(a.word, b.word));
}
