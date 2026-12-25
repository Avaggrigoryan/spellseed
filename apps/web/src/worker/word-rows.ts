import { wordKey, type Decision, type Lexicon, type Project, type WordState } from '@spellseed/core';
import type { View } from './view.ts';

/** Where a word stands: what somebody or the rule decided, or what makes a word known that nobody decided. */
export type Standing = WordState | 'ending' | 'parts';

export interface RowQuery {
  search: string;
  standing: Standing | 'all';
  order: 'often' | 'alphabet' | 'odd';
}

export interface WordRow {
  word: string;
  /** 0 for a word added by hand that is in none of the texts. */
  count: number;
  standing: Standing;
  /** For a refused word: what it should be. */
  fix?: string;
}

export interface WordRows {
  /** How many words the question finds. */
  total: number;
  /** The place of the first of `rows` among them. */
  from: number;
  rows: WordRow[];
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

/** A word of the texts by its entry id, or one added by hand. */
type Found = number | Decision;

function find(project: Project, view: View, { search, standing, order }: RowQuery): Found[] {
  const { lexicon, states, knownBy } = view;
  const fixed = fixedOf(project, lexicon);
  const matches = searcher(search, fixed, lexicon);
  const inTexts = inOrder(order, view, fixed).filter(
    (id) => (standing === 'all' || (knownBy[id] ?? states[id]) === standing) && matches.entry(id),
  );
  const { compare } = fixed.collator;
  const added = addedByHand(project, lexicon)
    .filter(({ word, verdict }) => (standing === 'all' || verdict === standing) && matches.word(word))
    .sort((a, b) => compare(a.word, b.word));
  if (order !== 'alphabet' || added.length === 0) return [...inTexts, ...added];
  const wordOf = (found: Found) => (typeof found === 'number' ? lexicon.entries[found]!.word : found.word);
  return [...inTexts, ...added].sort((a, b) => compare(wordOf(a), wordOf(b)));
}

function addedByHand(project: Project, lexicon: Lexicon): Decision[] {
  const { casing } = project.language;
  return [...project.decisions.values()].filter(({ word }) => !lexicon.byKey.has(wordKey(word, casing)));
}

/** The last answer, because scrolling asks the same question again and again. */
let last: { about: unknown[]; found: Found[]; standings: WordRows['standings'] } | undefined;

function answer(project: Project, view: View, query: RowQuery) {
  const about = [view.knownBy, project.decisions, query.search, query.standing, query.order];
  if (!last || about.some((part, index) => part !== last!.about[index])) {
    last = { about, found: find(project, view, query), standings: countStandings(project, view) };
  }
  return last;
}

function countStandings(project: Project, { lexicon, states, knownBy }: View): WordRows['standings'] {
  const counts: WordRows['standings'] = { yes: 0, no: 0, later: 0, auto: 0, open: 0, ending: 0, parts: 0 };
  states.forEach((state, id) => counts[knownBy[id] ?? state]++);
  for (const { verdict } of addedByHand(project, lexicon)) counts[verdict]++;
  return counts;
}

/** A stretch of the list. */
export function wordRows(project: Project, view: View, query: RowQuery, from: number, count: number): WordRows {
  const { found, standings } = answer(project, view, query);
  const { entries } = view.lexicon;
  const rows = found.slice(from, from + count).map((item): WordRow => {
    const isEntry = typeof item === 'number';
    const word = isEntry ? entries[item]!.word : item.word;
    const standing = isEntry ? (view.knownBy[item] ?? view.states[item]!) : item.verdict;
    const fix = standing === 'no' ? project.decisions.get(word)?.fix : undefined;
    return { word, count: isEntry ? entries[item]!.count : 0, standing, ...(fix !== undefined && { fix }) };
  });
  return { total: found.length, from, rows, standings };
}

/** Every word the question finds, for changing them all at once. */
export function wordsFound(project: Project, view: View, query: RowQuery): string[] {
  const { entries } = view.lexicon;
  return answer(project, view, query).found.map((item) => (typeof item === 'number' ? entries[item]!.word : item.word));
}
