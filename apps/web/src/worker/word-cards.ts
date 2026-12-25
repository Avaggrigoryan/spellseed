import {
  similarDecisions, titleCase, wordKey, type Lexicon, type Project, type Sample, type SuspicionReason, type WordEntry,
} from '@spellseed/core';
import type { View } from './view.ts';
import type { Standing } from './word-rows.ts';

/** A sentence of the user's text with the word in it. "…" says where it was cut. */
export interface Sentence {
  source: string;
  before: string;
  word: string;
  after: string;
}

/** Everything the screen shows about one word. */
export interface WordCard {
  /** As it would stand in the dictionary. */
  word: string;
  /** 0 for a word that is in none of the texts. */
  count: number;
  /** In how many texts. */
  sources: number;
  standing: Standing;
  reasons: SuspicionReason[];
  sentences: Sentence[];
  /** The other way to write its first letter, when the text does not settle whether the word is a name. */
  otherCase?: string;
  /** Other words with the same odd letters. They come with the card, because they are offered at the moment of the answer. */
  similar?: Similar;
}

/** Letters shown on either side when the sentence is long. */
const REACH = 120;
const SENTENCE_BEGINS = /\n|[.!?…։؟۔।॥።]["'”’»)\]]*\s+/gu;
const SENTENCE_ENDS = /\n|[.!?…։؟۔।॥።]["'”’»)\]]*(?=\s|$)/u;

export function sentenceAround(text: string, { start, end }: Pick<Sample, 'start' | 'end'>): Pick<Sentence, 'before' | 'word' | 'after'> {
  let before = text.slice(Math.max(0, start - REACH), start);
  const begin = [...before.matchAll(SENTENCE_BEGINS)].at(-1);
  if (begin) before = before.slice(begin.index + begin[0].length);
  else if (start > REACH) before = `… ${before.slice(before.search(/\s/) + 1)}`;

  let after = text.slice(end, end + REACH);
  const stop = SENTENCE_ENDS.exec(after);
  if (stop) after = after.slice(0, stop.index + stop[0].length).trimEnd();
  else if (end + REACH < text.length) after = `${after.slice(0, Math.max(0, after.search(/\s\S*$/)))} …`;
  return { before: before.trimStart(), word: text.slice(start, end), after };
}

function sentencesWith(entry: WordEntry, { sources }: Lexicon): Sentence[] {
  const sentences: Sentence[] = [];
  for (const sample of entry.samples) {
    const { text, title } = sources[sample.source]!;
    const sentence = { source: title, ...sentenceAround(text, sample) };
    if (!sentences.some((other) => other.before === sentence.before && other.after === sentence.after)) sentences.push(sentence);
  }
  return sentences;
}

export function cardOf(project: Project, view: View, id: number): WordCard {
  const { lexicon, suspicions, states, knownBy } = view;
  const entry = lexicon.entries[id]!;
  const { word, key, count, caseGuess, lower, sources } = entry;
  const title = titleCase(key, project.language.casing);
  const other = caseGuess ? title : word === title && lower === 0 ? key : word;
  const similar = similarTo(view, id);
  return {
    word,
    count,
    sources: sources.length,
    standing: knownBy[id] ?? states[id]!,
    reasons: suspicions[id]!.reasons,
    sentences: sentencesWith(entry, lexicon),
    ...(other !== word && { otherCase: other }),
    ...(similar && { similar }),
  };
}

/** The card for any word, also one that is not in the texts. */
export function cardFor(project: Project, view: View, word: string): WordCard {
  const id = view.lexicon.byKey.get(wordKey(word, project.language.casing));
  if (id !== undefined) return cardOf(project, view, id);
  return { word, count: 0, sources: 0, standing: project.decisions.get(word)?.verdict ?? 'open', reasons: [], sentences: [] };
}

export interface NextCards {
  which: 'open' | 'later';
  cards: WordCard[];
  /** How many of these there are, without those passed by. */
  left: number;
  /** Words nobody has decided, and words put off, without those a pattern explains. */
  open: number;
  later: number;
  /** What answering the next words changes: how many answers, and their share of the running text. */
  next: { answers: number; share: number };
}

/** So many answers are one sitting of a few minutes. */
const SITTING = 50;

/** The next words to ask about. `skip` has those the user passed by without an answer. */
export function nextCards(project: Project, view: View, which: 'open' | 'later', skip: readonly string[], count: number): NextCards {
  const { queue, lexicon } = view;
  const passed = new Set(skip.map((word) => lexicon.byKey.get(wordKey(word, project.language.casing))));
  const left = queue[which].filter((id) => !passed.has(id));
  const sitting = queue[which].slice(0, SITTING);
  const occurrences = sitting.reduce((sum, id) => sum + lexicon.entries[id]!.count, 0);
  return {
    which,
    cards: left.slice(0, count).map((id) => cardOf(project, view, id)),
    left: left.length,
    open: queue.open.length,
    later: queue.later.length,
    next: { answers: sitting.length, share: lexicon.totalTokens ? occurrences / lexicon.totalTokens : 0 },
  };
}

export interface Similar {
  letters: string;
  words: { word: string; count: number; standing: Standing }[];
}

/** Other words with the odd letters of this one, for answering them together. */
export function similarTo({ lexicon, suspicions, states, knownBy }: View, id: number): Similar | null {
  const similar = similarDecisions(lexicon, suspicions, states, id);
  // A single one comes up by itself soon enough.
  if (!similar || similar.ids.length < 2) return null;
  return {
    letters: similar.letters,
    words: similar.ids.map((other) => {
      const { word, count } = lexicon.entries[other]!;
      return { word, count, standing: knownBy[other] ?? states[other]! };
    }),
  };
}
