import {
  decisionAbout, decisionsApart, settlingFor, timesWritten, wordKey, type Decision, type Lexicon, type Project, type WordState,
} from '@spellseed/core';
import type { View } from './view.ts';

/** Where a word stands: what somebody or the rule decided, or what makes a word known that nobody decided. */
export type Standing = WordState | 'ending' | 'parts';

export interface RowQuery {
  search: string;
  standing: Standing | 'all';
  order: 'often' | 'alphabet' | 'odd';
  /** Another number asks for a list that is put together anew. */
  visit: number;
}

export interface FoundWord {
  word: string;
  /** The spellings in which a yes is one to this word. */
  settling: string[];
}

export interface WordRow extends FoundWord {
  /** 0 for a word that is in none of the texts. */
  count: number;
  standing: Standing;
  /** The spelling that somebody said yes to, when the texts have another one: "Rose". */
  as?: string;
  /** For a refused word: what it should be. */
  fix?: string;
  /** The row stands for a decision of its own: about a word that is in none of the texts, or about a name that they have in small letters. */
  apart?: 'word' | 'name';
}

/** What has become of a word that was asked for: it still is, only its row is left, or the list was put together anew without it. */
export type Place = 'fits' | 'stays' | 'missing';

export interface WordRows {
  /** How many rows the list has. */
  total: number;
  /** How many of their words are still what was asked for. */
  fitting: number;
  /** The place of the first of `rows` in the list. */
  from: number;
  rows: WordRow[];
  /** The words that the question names, wherever their rows are. */
  chosen: ReadonlyMap<string, Place>;
  /** All words by where they stand, whatever was asked. */
  standings: Record<Standing, number>;
}

/** What the list knows about the words of the texts whatever was decided, worked out when first needed. */
interface Fixed {
  collator: Intl.Collator;
  /** The words without accents, for searching. */
  plain?: string[];
  alphabet?: number[];
  odd?: number[];
}

const remembered = new WeakMap<Lexicon, Fixed>();

function fixedOf(project: Project, lexicon: Lexicon): Fixed {
  let fixed = remembered.get(lexicon);
  if (!fixed) remembered.set(lexicon, (fixed = { collator: collatorFor(project.language.tag) }));
  return fixed;
}

function collatorFor(tag: string): Intl.Collator {
  try {
    return new Intl.Collator(tag);
  } catch {
    return new Intl.Collator('en');
  }
}

/** Small letters without accents: nobody should need a special keyboard to find a word. */
const plain = (text: string): string => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().normalize('NFC');

/** A search with accents finds words with these accents, one without finds words with any. */
function searcher(search: string, fixed: Fixed, lexicon: Lexicon): { entry: (id: number) => boolean; word: (word: string) => boolean } {
  const wanted = search.trim().toLowerCase().normalize('NFC');
  if (wanted === '') return { entry: () => true, word: () => true };
  if (plain(wanted) !== wanted) {
    const word = (text: string) => text.toLowerCase().includes(wanted);
    return { entry: (id) => word(lexicon.entries[id]!.word), word };
  }
  const all = (fixed.plain ??= lexicon.entries.map(({ word }) => plain(word)));
  return { entry: (id) => all[id]!.includes(wanted), word: (text) => plain(text).includes(wanted) };
}

function inOrder(order: RowQuery['order'], { lexicon, suspicions, usefulOrder }: View, fixed: Fixed): number[] {
  const { entries } = lexicon;
  if (order === 'alphabet') {
    const { compare } = fixed.collator;
    return (fixed.alphabet ??= entries.map(({ id }) => id).sort((a, b) => compare(entries[a]!.word, entries[b]!.word)));
  }
  if (order === 'odd') return (fixed.odd ??= [...usefulOrder].sort((a, b) => suspicions[b]!.score - suspicions[a]!.score));
  return usefulOrder;
}

/** A word of the texts by its entry id, or one that is only decided. */
type Found = number | Decision;

function find(project: Project, view: View, { search, standing, order }: RowQuery): Found[] {
  const { lexicon, states, knownBy } = view;
  const fixed = fixedOf(project, lexicon);
  const matches = searcher(search, fixed, lexicon);
  const inTexts = inOrder(order, view, fixed).filter(
    (id) => (standing === 'all' || (knownBy[id] ?? states[id]) === standing) && matches.entry(id),
  );
  const { compare } = fixed.collator;
  const added = decisionsApart(project, lexicon)
    .filter(({ word, verdict }) => (standing === 'all' || verdict === standing) && matches.word(word))
    .sort((a, b) => compare(a.word, b.word));
  if (order !== 'alphabet' || added.length === 0) return [...inTexts, ...added];
  const wordOf = (found: Found) => (typeof found === 'number' ? lexicon.entries[found]!.word : found.word);
  return [...inTexts, ...added].sort((a, b) => compare(wordOf(a), wordOf(b)));
}

interface Answer {
  about: unknown[];
  found: Found[];
  /** To look up whether a word is among them. Worked out when first needed. */
  names?: ReadonlySet<number | string>;
  standings: WordRows['standings'];
}

/** The last one, because scrolling asks the same question again and again. */
let last: Answer | undefined;

function answer(project: Project, view: View, query: RowQuery): Answer {
  const about = [view.knownBy, project.decisions, query.search, query.standing, query.order];
  if (!last || about.some((part, index) => part !== last!.about[index])) {
    last = { about, found: find(project, view, query), standings: countStandings(project, view) };
  }
  return last;
}

function countStandings(project: Project, { lexicon, states, knownBy }: View): WordRows['standings'] {
  const counts: WordRows['standings'] = { yes: 0, no: 0, later: 0, auto: 0, open: 0, ending: 0, parts: 0 };
  states.forEach((state, id) => counts[knownBy[id] ?? state]++);
  for (const { verdict } of decisionsApart(project, lexicon)) counts[verdict]++;
  return counts;
}

/** The answer that the list was put together from, and the last one that brought nothing new to it. */
let shown: { about: unknown[]; list: Answer; upTo: Answer } | undefined;

const nameOf = (item: Found) => (typeof item === 'number' ? item : item.word);
const namesIn = (answer: Answer) => (answer.names ??= new Set(answer.found.map(nameOf)));

/**
 * A list stays as it is while somebody works in it, also when an answer has put some of its words elsewhere. Otherwise
 * the next word would come under the hand, and whoever has selected words over several screens would lose the place. It
 * is put together anew for another question or visit, and when it lacks a word.
 */
function listFor(project: Project, view: View, query: RowQuery): Answer {
  const now = answer(project, view, query);
  const about = [view.lexicon, query.visit, query.search, query.standing, query.order];
  const before = shown && about.every((part, index) => part === shown!.about[index]) ? shown : undefined;
  if (before && (before.upTo === now || now.found.every((item) => namesIn(before.list).has(nameOf(item))))) before.upTo = now;
  else shown = { about, list: now, upTo: now };
  return shown!.list;
}

/** A stretch of the list, and what has become of the `chosen` words. */
export function wordRows(
  project: Project, view: View, query: RowQuery, from: number, count: number, chosen: readonly string[] = [],
): WordRows {
  const list = listFor(project, view, query);
  const now = answer(project, view, query);
  const { entries, byKey } = view.lexicon;
  const placeOf = (word: string): Place => {
    const id = byKey.get(wordKey(word, project.language.casing)) ?? -1;
    const name = entries[id]?.word === word ? id : word;
    return namesIn(now).has(name) ? 'fits' : namesIn(list).has(name) ? 'stays' : 'missing';
  };
  return {
    total: list.found.length,
    fitting: now.found.length,
    from,
    rows: list.found.slice(from, from + count).map((item) => rowOf(project, view, item)),
    chosen: new Map(chosen.map((word) => [word, placeOf(word)])),
    standings: now.standings,
  };
}

function rowOf(project: Project, view: View, item: Found): WordRow {
  const { lexicon, knownBy, states } = view;
  const { word, settling } = foundWord(project, view, item);
  const { casing } = project.language;
  const said = decisionAbout(word, settling, project);
  const entry = lexicon.entries[typeof item === 'number' ? item : (lexicon.byKey.get(wordKey(word, casing)) ?? -1)];
  const isOfTexts = typeof item === 'number';
  const standing = isOfTexts ? (knownBy[item] ?? states[item]!) : (said?.verdict ?? 'open');
  return {
    word,
    settling,
    count: !entry ? 0 : isOfTexts ? entry.count : timesWritten(word, entry, casing),
    standing,
    ...(standing === 'yes' && said!.word !== word && { as: said!.word }),
    ...(standing === 'no' && said?.fix !== undefined && { fix: said.fix }),
    ...(!isOfTexts && { apart: entry ? ('name' as const) : ('word' as const) }),
  };
}

/** Every word the question finds, for changing them all at once. */
export function wordsFound(project: Project, view: View, query: RowQuery): FoundWord[] {
  return answer(project, view, query).found.map((item) => foundWord(project, view, item));
}

function foundWord({ language }: Project, { lexicon }: View, item: Found): FoundWord {
  const { word } = typeof item === 'number' ? lexicon.entries[item]! : item;
  return { word, settling: settlingFor(word, lexicon, language.casing) };
}
