import type { Lexicon } from '../types.ts';
import { letters } from './letters.ts';
import { findVowels } from './vowels.ts';

/** What the learner needs to know about the word list, worked out once and shared by every question. */
export interface PatternIndex {
  /** Lower-cased words by entry id. */
  keys: string[];
  /** Letters of all words as numbers, one word after the other; word `id` is `offsets[id]` to `offsets[id + 1]`. */
  codes: Uint16Array;
  offsets: Uint32Array;
  alphabet: Map<string, number>;
  /** 1 for every letter (by number) that is a vowel. */
  vowels: Uint8Array;
  growth: { start: Growth; end: Growth };
  neighbours: { start?: Neighbours; end?: Neighbours };
}

/**
 * `growth[length][added]`: into how many words the average word of that length continues by adding that many
 * letters at one end. Together with the share of words that have a given ending, it says how often a pair
 * like al/altı turns up by accident.
 */
export type Growth = Float64Array[];

/** Words in an order that puts those that differ only at one end next to each other. */
export interface Neighbours {
  ids: Uint32Array;
  /** The words in that order; written backwards when they differ at the start. */
  texts: string[];
  /** Where each entry stands in the order. */
  places: Uint32Array;
  /** How many letters each word shares with the next, counted from the end that stays the same. */
  shared: Uint8Array;
}

export const MAX_ADDED = 8;
export const MAX_LENGTH = 24;
/** Growth is an average, so a sample of this many words is plenty. */
const SAMPLE = 25_000;
const MAX_CODE = 0xffff;

const cache = new WeakMap<Lexicon, PatternIndex>();

/**
 * Optional: `findCandidates` and `suggestEndings` call it themselves and remember the result per lexicon.
 * Call it early to move the cost (a few tenths of a second for 100,000 words) out of the first question.
 */
export function prepareIndex(lexicon: Lexicon): PatternIndex {
  const known = cache.get(lexicon);
  if (known) return known;

  const keys = lexicon.entries.map((entry) => entry.key);
  const words = keys.map(letters);
  const offsets = new Uint32Array(words.length + 1);
  words.forEach((word, id) => (offsets[id + 1] = offsets[id]! + word.length));

  const codes = new Uint16Array(offsets[words.length]!);
  const alphabet = new Map<string, number>();
  let at = 0;
  for (const word of words) {
    for (const letter of word) {
      let code = alphabet.get(letter);
      // Only garbage has more different letters than fit; the last ones then share a number.
      if (code === undefined) alphabet.set(letter, (code = Math.min(alphabet.size, MAX_CODE - 1)));
      codes[at++] = code;
    }
  }

  const vowels = findVowels(codes, offsets, Math.min(alphabet.size, MAX_CODE));
  // A hyphen or apostrophe alternates with consonants too, but it is no vowel.
  for (const [letter, code] of alphabet) if (!/\p{L}|\p{M}/u.test(letter)) vowels[code] = 0;

  const index: PatternIndex = {
    keys,
    codes,
    offsets,
    alphabet,
    vowels,
    growth: { start: growth(words, lexicon.byKey, false), end: growth(words, lexicon.byKey, true) },
    neighbours: {},
  };
  cache.set(lexicon, index);
  return index;
}

function growth(words: string[][], byKey: Map<string, number>, atEnd: boolean): Growth {
  const table: Growth = Array.from({ length: MAX_LENGTH + 1 }, () => new Float64Array(MAX_ADDED + 1));
  const ofLength = new Float64Array(MAX_LENGTH + 1);
  for (const word of words) ofLength[Math.min(word.length, MAX_LENGTH)]!++;
  const step = Math.max(1, Math.floor(words.length / SAMPLE));
  for (let i = 0; i < words.length; i += step) {
    const word = words[i]!;
    for (let added = 1; added <= MAX_ADDED && added < word.length; added++) {
      const rest = atEnd ? word.slice(0, -added) : word.slice(added);
      if (byKey.has(rest.join(''))) table[Math.min(rest.length, MAX_LENGTH)]![added]! += step;
    }
  }
  table.forEach((row, length) => row.forEach((n, added) => (row[added] = n / Math.max(1, ofLength[length]!))));
  return table;
}

/** Words that share everything but one end, side by side. Sorting takes a moment, so only when asked for. */
export function neighboursAt(index: PatternIndex, atEnd: boolean): Neighbours {
  const side = atEnd ? 'end' : 'start';
  const known = index.neighbours[side];
  if (known) return known;
  const text = atEnd ? index.keys : index.keys.map(backwards);
  // Plain code unit order: nobody sees it, it only has to put equal beginnings together.
  const ids = Uint32Array.from(text, (_, id) => id).sort((a, b) => (text[a]! < text[b]! ? -1 : 1));
  const places = new Uint32Array(ids.length);
  const shared = new Uint8Array(ids.length);
  ids.forEach((id, place) => {
    places[id] = place;
    const next = ids[place + 1];
    if (next !== undefined) shared[place] = sharedLetters(index, id, next, atEnd);
  });
  return (index.neighbours[side] = { ids, texts: Array.from(ids, (id) => text[id]!), places, shared });
}

function sharedLetters(index: PatternIndex, a: number, b: number, atEnd: boolean): number {
  const most = Math.min(255, wordLength(index, a), wordLength(index, b));
  let same = 0;
  while (same < most && letterAt(index, a, same, atEnd) === letterAt(index, b, same, atEnd)) same++;
  return same;
}

export function wordLength({ offsets }: PatternIndex, id: number): number {
  return offsets[id + 1]! - offsets[id]!;
}

/** The letter at a distance from the end that stays the same: from the start for endings, from the end for beginnings. */
export function letterAt({ codes, offsets }: PatternIndex, id: number, distance: number, atEnd: boolean): number {
  return codes[atEnd ? offsets[id]! + distance : offsets[id + 1]! - 1 - distance]!;
}

export function backwards(text: string): string {
  let out = '';
  for (let i = text.length - 1; i >= 0; i--) out += text[i];
  return out;
}
