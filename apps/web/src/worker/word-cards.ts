import {
  capitalized, decisionAbout, passingSpellings, settlingSpellings, similarDecisions, smallLetters, speaksFor, timesWritten, tokenize, wordKey,
  type Lexicon, type Project, type Sample, type SuspicionReason,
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
  /** The spellings in which a yes is one to this word. */
  settling: string[];
  /** 0 for a word that is in none of the texts. */
  count: number;
  /** In how many texts. 0 when that is not known. */
  sources: number;
  standing: Standing;
  reasons: SuspicionReason[];
  sentences: Sentence[];
  /** The other way to write its first letter, when the text does not settle whether the word is a name. */
  otherCase?: string;
  /** Other words with the same odd letters. They come with the card, because they are offered at the moment of the answer. */
  similar?: Similar;
}

const SENTENCES = 3;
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

function sentencesAt(places: readonly Sample[], { sources }: Lexicon): Sentence[] {
  const sentences: Sentence[] = [];
  for (const sample of places) {
    const { text, title } = sources[sample.source]!;
    const sentence = { source: title, ...sentenceAround(text, sample) };
    if (!sentences.some((other) => other.before === sentence.before && other.after === sentence.after)) sentences.push(sentence);
  }
  return sentences;
}

export function cardOf(project: Project, view: View, id: number): WordCard {
  const { lexicon, suspicions, states, knownBy } = view;
  const entry = lexicon.entries[id]!;
  const { word, count, caseGuess, lower, sources } = entry;
  const { casing } = project.language;
  const small = smallLetters(word, casing);
  const title = capitalized(small, casing);
  const other = caseGuess ? title : word === title && lower === 0 ? small : word;
  const similar = similarTo(project, view, id);
  return {
    word,
    settling: settlingSpellings(entry, casing),
    count,
    sources: sources.length,
    standing: knownBy[id] ?? states[id]!,
    reasons: suspicions[id]!.reasons,
    sentences: sentencesAt(entry.samples, lexicon),
    ...(other !== word && { otherCase: other }),
    ...(similar && { similar }),
  };
}

/** Letters that every text has as they are, unlike apostrophes and palochka. */
const PLAIN = /(?:(?![Ӏӏꞌ])[\p{Lu}\p{Lt}\p{Ll}\p{M}])+/gu;

/** The first places that have a word in just this spelling. An entry only knows those that have it in any. */
function placesOf(word: string, most: number, { language, clean }: Project, { sources }: Lexicon): Sample[] {
  const places: Sample[] = [];
  const [part = word] = (word.match(PLAIN) ?? []).sort((a, b) => b.length - a.length);
  for (const [source, { text }] of sources.entries()) {
    // Only the lines that can have it, because cutting all texts into words takes seconds. No word goes on in the next line.
    for (let at = text.indexOf(part); at >= 0 && places.length < most; ) {
      const start = text.lastIndexOf('\n', at) + 1;
      const next = text.indexOf('\n', at);
      const end = next < 0 ? text.length : next;
      for (const token of tokenize(text.slice(start, end), language, clean)) {
        if (token.word === word) places.push({ source, start: start + token.start, end: start + token.end });
      }
      at = text.indexOf(part, end);
    }
  }
  return places.slice(0, most);
}

/**
 * The card for any word, also for one that is not in the texts, or a name that they mostly have in small letters. Without
 * a yes to the name there is only the word in small letters, but a row of the list is still one of the name.
 */
export function cardFor(project: Project, view: View, word: string, isRow = false): WordCard {
  const { lexicon } = view;
  const { casing } = project.language;
  const entry = lexicon.entries[lexicon.byKey.get(wordKey(word, casing)) ?? -1];
  const isName = isRow || project.decisions.get(word)?.verdict === 'yes';
  const isApart = !entry || (isName && !speaksFor(entry.word, settlingSpellings(entry, casing), word, casing));
  if (!isApart) return cardOf(project, view, entry.id);
  const settling = passingSpellings(word, casing);
  const count = entry ? timesWritten(word, entry, casing) : 0;
  return {
    word,
    settling,
    count,
    sources: 0,
    standing: decisionAbout(word, settling, project)?.verdict ?? 'open',
    reasons: [],
    sentences: count > 0 ? sentencesAt(placesOf(word, SENTENCES, project, lexicon), lexicon) : [],
  };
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
  words: { word: string; settling: string[]; count: number; standing: Standing }[];
}

/** Other words with the odd letters of this one, for answering them together. */
export function similarTo(project: Project, { lexicon, suspicions, states, knownBy }: View, id: number): Similar | null {
  const similar = similarDecisions(lexicon, suspicions, states, id);
  // A single one comes up by itself soon enough.
  if (!similar || similar.ids.length < 2) return null;
  return {
    letters: similar.letters,
    words: similar.ids.map((other) => {
      const entry = lexicon.entries[other]!;
      const { word, count } = entry;
      return { word, settling: settlingSpellings(entry, project.language.casing), count, standing: knownBy[other] ?? states[other]! };
    }),
  };
}
