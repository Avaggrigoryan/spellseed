import {
  applyOp, bulkAdvice, findCandidates, formsOf, isRefused, refusedBy, rowsToCheck, shapeOf, suggestEndings, wordKey,
  type EndingSuggestion, type Pattern, type PatternCandidate, type PatternMember, type Project,
} from '@spellseed/core';
import type { View } from './view.ts';

/** A form in the grid: it occurs in the texts, it is only worked out, or somebody keeps it out of the word list. */
export interface FormCell {
  text: string;
  standing: 'seen' | 'guessed' | 'refused';
}

/** A word and what each form of the pattern makes of it, null where the form does not fit. */
export interface FormRow {
  word: string;
  /** Occurrences in the texts. */
  count: number;
  forms: (FormCell | null)[];
}

export interface PatternRows {
  /** The rows asked for, or the first to look at when none were. */
  rows: FormRow[];
  /** Those that come after them. */
  next: FormRow[];
  /** All words of the texts that may behave alike and have no answer yet. */
  candidates: number;
  /** The rest that may be accepted together, when enough was checked and nearly all of it was right. */
  bulk: { checked: number; right: number; members: PatternMember[] } | null;
}

/** What a pattern does for the dictionary. */
export interface PatternFacts {
  id: string;
  /** Words that take these forms, the example among them, and how many of them nobody looked at. */
  words: number;
  unseen: number;
  refused: number;
  /** Different words it makes, and how many of them are in the texts. */
  forms: number;
  inTexts: number;
  /** Words of the texts that nobody decided and that are known because of it. */
  explains: number;
}

const find = (project: Project, id: string) => project.patterns.find((pattern) => pattern.id === id);

function rowMaker(project: Project, { lexicon }: View, pattern: Pattern) {
  const { casing } = project.language;
  return (word: string): FormRow => {
    const forms = formsOf(pattern, word).map((text): FormCell | null => {
      if (text === null) return null;
      // It would go into the dictionary just like this. So a yes to the name "Bali" does not speak for a form "bali".
      return { text, standing: isRefused(text, project) ? 'refused' : lexicon.byKey.has(wordKey(text, casing)) ? 'seen' : 'guessed' };
    });
    const id = lexicon.byKey.get(wordKey(word, casing));
    return { word, count: id === undefined ? 0 : lexicon.entries[id]!.count, forms };
  };
}

export interface RowsQuestion {
  /** The pattern. */
  id: string;
  /** The words on the screen: they stay, whatever would be better by now. */
  now: string[];
  /** Words somebody passed by without an answer. */
  passed: string[];
  count: number;
}

/** The next words to look at. */
export function patternRows(project: Project, view: View, { id, now, passed, count }: RowsQuestion): PatternRows {
  const pattern = find(project, id);
  if (!pattern) return { rows: [], next: [], candidates: 0, bulk: null };
  const { lexicon, states } = view;
  const candidates = findCandidates(pattern, lexicon, { casing: project.language.casing, states, decisions: project.decisions });
  const byWord = new Map(candidates.map((candidate) => [candidate.word, candidate]));
  const kept = now.map((word) => byWord.get(word)).filter((candidate): candidate is PatternCandidate => candidate !== undefined);
  const waiting = candidates.filter(({ word }) => !passed.includes(word));
  const rows = kept.length > 0 ? kept : rowsToCheck(waiting, count);
  const next = rowsToCheck(waiting.filter((candidate) => !rows.includes(candidate)), count);
  const toRow = rowMaker(project, view, pattern);
  const advice = bulkAdvice(pattern, candidates);
  return {
    rows: rows.map(({ word }) => toRow(word)),
    next: next.map(({ word }) => toRow(word)),
    candidates: candidates.length,
    bulk: advice && {
      checked: advice.checked,
      right: advice.right,
      members: advice.words.map((word) => ({ word, verdict: 'yes', except: refusedForms(toRow(word)), via: 'bulk' })),
    },
  };
}

const refusedForms = ({ forms }: FormRow): number[] => forms.flatMap((form, index) => (form?.standing === 'refused' ? [index] : []));

/** The row of one word, whether or not it has an answer. */
export function formRow(project: Project, view: View, id: string, word: string): FormRow | null {
  const pattern = find(project, id);
  return pattern ? rowMaker(project, view, pattern)(word) : null;
}

export function patternFacts(project: Project, { lexicon, knownBy }: View): PatternFacts[] {
  const { casing } = project.language;
  const isOut = refusedBy(project);
  return project.patterns.map((pattern) => {
    const yes = pattern.members.filter(({ verdict }) => verdict === 'yes');
    const made = new Set<string>();
    const add = (word: string) => {
      if (!isOut(word)) made.add(word);
    };
    for (const { word, except } of yes) {
      add(word);
      formsOf(pattern, word).forEach((form, index) => {
        if (form !== null && !except.includes(index)) add(form);
      });
    }
    for (const form of pattern.example.forms) if (!hasForm(pattern, form)) add(form);
    const entries = new Set([...made].map((form) => lexicon.byKey.get(wordKey(form, casing))).filter((id) => id !== undefined));
    return {
      id: pattern.id,
      words: yes.length,
      unseen: yes.filter(({ via }) => via === 'bulk').length,
      refused: pattern.members.length - yes.length,
      forms: made.size,
      inTexts: entries.size,
      explains: [...entries].filter((id) => knownBy[id] === 'ending').length,
    };
  });
}

const hasForm = ({ ops, example }: Pattern, form: string) => ops.some((op) => applyOp(example.base, op) === form);

/** A form is at most so many letters longer than its word. Longer ones are usually two words written as one. */
const LONGEST_ENDING = 8;
/** Letters at the end that a form may replace. */
const MAY_CHANGE = 2;

/** Words of the texts that may be forms of this one, for ticking off instead of typing. */
export function relativesOf(project: Project, { lexicon, states }: View, word: string, count: number): string[] {
  const key = wordKey(word.normalize('NFC').trim(), project.language.casing);
  if (key.length < 2) return [];
  const stem = key.slice(0, Math.max(3, Math.ceil(key.length * 0.6), key.length - MAY_CHANGE));
  const isName = (other: string) => shapeOf(other, project.language.casing) === 'title';
  const wantsNames = isName(word);
  const rank = (other: string) => {
    if (other.length > key.length + LONGEST_ENDING) return 0;
    if (other.startsWith(key) || (key.length > 2 && other.endsWith(key))) return 3;
    if (key.length > 3 && other.includes(key)) return 2;
    return other.startsWith(stem) && other.length <= key.length + 4 ? 1 : 0;
  };
  return lexicon.entries
    .filter((entry) => entry.key !== key && states[entry.id] !== 'no')
    .map((entry) => ({ entry, rank: rank(entry.key), isOther: !wantsNames && isName(entry.word) }))
    .filter((found) => found.rank > 0)
    .sort((a, b) =>
      Number(a.isOther) - Number(b.isOther) || b.rank - a.rank || a.entry.key.length - b.entry.key.length || b.entry.count - a.entry.count,
    )
    .slice(0, count)
    .map(({ entry }) => entry.word);
}

/** Suggestions looked through for words to begin with, and the forms a word should have to be a good one. */
const TELLING = 12;
const ENOUGH_FORMS = 3;

export interface Starter {
  word: string;
  /** How many of the most common endings it occurs with. */
  forms: number;
}

let last: { about: unknown[]; found: EndingSuggestion[] } | undefined;

/** Endings the texts themselves suggest. Remembered, because it takes a while and two places ask for them. */
export function suggestions(project: Project, { lexicon, states }: View): EndingSuggestion[] {
  const about = [lexicon, states, project.patterns];
  if (!last || about.some((part, index) => part !== last!.about[index])) {
    last = { about, found: suggestEndings(lexicon, states, { casing: project.language.casing, patterns: project.patterns }) };
  }
  return last.found;
}

/** Words that occur in many forms: good ones to teach first. */
export function starters(project: Project, view: View, count: number): Starter[] {
  const { lexicon, states } = view;
  const { casing } = project.language;
  const ops = suggestions(project, view).slice(0, TELLING).map(({ op }) => op);
  const taught = new Set(project.patterns.flatMap(({ members }) => members.map(({ word }) => wordKey(word, casing))));
  return lexicon.entries
    .filter(({ id, key, word }) => states[id] !== 'no' && key.length > 2 && shapeOf(word, casing) !== 'title' && !taught.has(key))
    .map(({ key, word, count: seen }) => ({
      word,
      seen,
      forms: ops.filter((op) => {
        const form = applyOp(key, op);
        return form !== null && lexicon.byKey.has(form);
      }).length,
    }))
    .filter(({ forms }) => forms >= ENOUGH_FORMS)
    .sort((a, b) => b.forms - a.forms || b.seen - a.seen)
    .slice(0, count)
    .map(({ word, forms }) => ({ word, forms }));
}
