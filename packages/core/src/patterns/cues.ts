import type { Lexicon } from '../types.ts';
import { letters } from './letters.ts';
import { neighboursAt, wordLength, type PatternIndex } from './word-index.ts';

/**
 * Cues: what can be seen about a word at the place where an op would change it. The learner counts how
 * often each op was seen with each value of a cue; the cues themselves know nothing about any language.
 */

/** One value per row, as small numbers. -1 where the cue has nothing to say. */
export interface Cue {
  values: Int32Array;
  size: number;
}

/** The part of an op that concerns one end of the word, with letters as numbers. */
export interface Edge {
  atEnd: boolean;
  strip: string;
  stripLength: number;
  add: string;
  addCodes: number[];
}

/** What stands next to the cut: the nearest letter, two and three letters, and the nearest vowel. */
export interface Context {
  letters: [Cue, Cue, Cue];
  vowel: Cue;
}

export class Cues {
  readonly #index: PatternIndex;
  readonly #lexicon: Lexicon;
  readonly #rows: Uint32Array;
  readonly #refused: Uint8Array | null;
  /** Number for "no letter there", one past the alphabet. */
  readonly #none: number;
  readonly #contexts = new Map<string, Context>();
  readonly #cuts = new Map<string, Cut>();
  readonly #tails = new Map<boolean, Cue>();

  constructor(index: PatternIndex, lexicon: Lexicon, rows: Uint32Array, refused: Uint8Array | null) {
    this.#index = index;
    this.#lexicon = lexicon;
    this.#rows = rows;
    this.#refused = refused;
    this.#none = index.alphabet.size;
    this.capital = {
      values: Int32Array.from(rows, (id) => Number(lexicon.entries[id]!.word !== index.keys[id])),
      size: 2,
    };
  }

  /** Whether the word is written with a capital. */
  readonly capital: Cue;

  /** The end of the stem each op would be attached to: for -ar → -o that is what comes before "ar". */
  context(edge: Edge): Context {
    return remember(this.#contexts, `${edge.atEnd} ${edge.stripLength}`, () => {
      const { codes, offsets } = this.#index;
      const near = [0, 1, 2].map(() => ({ values: new Int32Array(this.#rows.length), ids: new Map<number, number>() }));
      const vowel = new Int32Array(this.#rows.length);
      this.#rows.forEach((id, row) => {
        const at = this.#positionAt(id, edge.stripLength, edge.atEnd);
        const step = edge.atEnd ? -1 : 1;
        let combined = 0;
        near.forEach(({ values, ids }, distance) => {
          const position = at + step * distance;
          const inside = position >= offsets[id]! && position < offsets[id + 1]!;
          combined = combined * (this.#none + 1) + (inside ? codes[position]! : this.#none);
          values[row] = remember(ids, combined, () => ids.size);
        });
        vowel[row] = this.#vowelFrom(id, at, step);
      });
      const [one, two, three] = near.map(({ values, ids }): Cue => ({ values, size: ids.size }));
      return { letters: [one!, two!, three!], vowel: { values: vowel, size: this.#none + 1 } };
    });
  }

  /**
   * How well each row's stem sounds before (or after) what the op adds, as a log ratio: the letter and the
   * vowel next to the cut, in words that have this ending against all words cut at the same place. It needs no
   * base words in the text, so it already works when there are only a few thousand words.
   */
  sound(edge: Edge): Float64Array {
    const result = new Float64Array(this.#rows.length);
    const added = edge.addCodes.length;
    if (added === 0) return result;
    const { keys, offsets } = this.#index;
    const cut = this.#cutAll(added, edge.atEnd);
    const letterSeen = new Float64Array(this.#none + 1);
    const vowelSeen = new Float64Array(this.#none + 1);
    let alike = 0;
    keys.forEach((key, id) => {
      if (offsets[id + 1]! - offsets[id]! <= added) return;
      if (edge.atEnd ? !key.endsWith(edge.add) : !key.startsWith(edge.add)) return;
      alike++;
      letterSeen[cut.letter[id]!]!++;
      vowelSeen[cut.vowel[id]!]!++;
    });
    const share = alike / Math.max(1, cut.total);
    const rarity = (seen: number, all: number) => clampLog(Math.min(1, (seen + 1) / (all * share + 1)));
    this.#rows.forEach((id, row) => {
      const at = this.#positionAt(id, edge.stripLength, edge.atEnd);
      const letter = at >= offsets[id]! && at < offsets[id + 1]! ? this.#index.codes[at]! : this.#none;
      const vowel = this.#vowelFrom(id, at, edge.atEnd ? -1 : 1);
      result[row] = rarity(letterSeen[letter]!, cut.letters[letter]!) + rarity(vowelSeen[vowel]!, cut.vowels[vowel]!);
    });
    return result;
  }

  /**
   * What is left of a row's word when another word is taken off its other side: huzur|un, kormány|a.
   * Words that already carry an ending take different further endings than bare ones do, and this shows it
   * without anyone having taught that ending.
   */
  tail(atEnd: boolean): Cue {
    return remember(this.#tails, atEnd, () => {
      const ids = new Map<string, number>();
      const values = new Int32Array(this.#rows.length).fill(-1);
      this.#rows.forEach((id, row) => {
        const word = letters(this.#index.keys[id]!);
        for (let size = 1; size <= 5 && word.length - size >= Math.max(2, size); size++) {
          const stem = (atEnd ? word.slice(0, -size) : word.slice(size)).join('');
          const found = this.#lexicon.byKey.get(stem);
          if (found === undefined || this.#refused?.[found]) continue;
          const tail = (atEnd ? word.slice(-size) : word.slice(0, size)).join('');
          values[row] = remember(ids, tail, () => ids.size);
          return;
        }
      });
      return { values, size: ids.size };
    });
  }

  /**
   * Forms in the text whose ending is one letter away from the op's: geçti when the op would make geçdi.
   * If the two endings share out the words between them, one speaks against the other.
   */
  rivals(edge: Edge): Rivals {
    const rows: number[] = [];
    const values: number[] = [];
    const ids = new Map<number, number>();
    if (edge.addCodes.length === 0) return { rows, values, size: 0 };
    const { keys, codes, offsets } = this.#index;
    const { ids: order, places, shared } = neighboursAt(this.#index, edge.atEnd);
    this.#rows.forEach((id, row) => {
      const key = keys[id]!;
      if (edge.atEnd ? !key.endsWith(edge.strip) : !key.startsWith(edge.strip)) return;
      const stem = wordLength(this.#index, id) - edge.stripLength;
      if (stem < 1) return;
      const consider = (other: number): void => {
        const extra = wordLength(this.#index, other) - stem;
        if (extra < 1 || Math.abs(extra - edge.addCodes.length) > 1 || this.#refused?.[other]) return;
        const start = edge.atEnd ? offsets[other]! + stem : offsets[other]!;
        if (!oneLetterApart(codes, start, extra, edge.addCodes)) return;
        rows.push(row);
        values.push(remember(ids, packed(codes, start, extra), () => ids.size));
      };
      const place = places[id]!;
      for (let i = place + 1; i < place + MAX_NEIGHBOURS && shared[i - 1]! >= stem; i++) consider(order[i]!);
      for (let i = place - 1; i > place - MAX_NEIGHBOURS && i >= 0 && shared[i]! >= stem; i--) consider(order[i]!);
    });
    return { rows, values, size: ids.size };
  }

  #positionAt(id: number, skipped: number, atEnd: boolean): number {
    const { offsets } = this.#index;
    return atEnd ? offsets[id + 1]! - 1 - skipped : offsets[id]! + skipped;
  }

  #vowelFrom(id: number, at: number, step: number): number {
    const { codes, offsets, vowels } = this.#index;
    for (let i = at; i >= offsets[id]! && i < offsets[id + 1]!; i += step) if (vowels[codes[i]!]) return codes[i]!;
    return this.#none;
  }

  /** Letter and vowel next to the cut when `removed` letters are taken off every word of the lexicon. */
  #cutAll(removed: number, atEnd: boolean): Cut {
    return remember(this.#cuts, `${atEnd} ${removed}`, () => {
      const { codes, offsets, keys } = this.#index;
      const cut: Cut = {
        letter: new Uint32Array(keys.length),
        vowel: new Uint32Array(keys.length),
        letters: new Float64Array(this.#none + 1),
        vowels: new Float64Array(this.#none + 1),
        total: 0,
      };
      for (let id = 0; id < keys.length; id++) {
        if (offsets[id + 1]! - offsets[id]! <= removed) continue;
        const at = this.#positionAt(id, removed, atEnd);
        cut.total++;
        cut.letters[(cut.letter[id] = codes[at]!)]!++;
        cut.vowels[(cut.vowel[id] = this.#vowelFrom(id, at, atEnd ? -1 : 1))]!++;
      }
      return cut;
    });
  }
}

/** Pairs of row and value, since a row can have several. */
export interface Rivals {
  rows: number[];
  values: number[];
  size: number;
}

interface Cut {
  letter: Uint32Array;
  vowel: Uint32Array;
  letters: Float64Array;
  vowels: Float64Array;
  total: number;
}

/** Very short stems have thousands of neighbours; the nearest few hundred will do. */
const MAX_NEIGHBOURS = 400;

/** A number for a run of letters. Two long runs may share one, which only makes a rare rival look less rare. */
function packed(codes: Uint16Array, start: number, length: number): number {
  let number = 0;
  for (let i = start; i < start + length; i++) number = (number * 0x10001 + codes[i]! + 1) % Number.MAX_SAFE_INTEGER;
  return number;
}

const MOST = Math.log(1.5);
const LEAST = Math.log(0.01);

/** Log of a ratio, kept within bounds so that no single cue decides alone. */
export function clampLog(ratio: number): number {
  return Math.max(LEAST, Math.min(MOST, Math.log(ratio)));
}

/** True when the letters from `start` on become `wanted` by changing, adding or dropping exactly one. */
export function oneLetterApart(codes: Uint16Array, start: number, length: number, wanted: number[]): boolean {
  const difference = length - wanted.length;
  if (Math.abs(difference) > 1) return false;
  const shorter = Math.min(length, wanted.length);
  let same = 0;
  while (same < shorter && codes[start + same] === wanted[same]) same++;
  if (same === shorter) return difference !== 0;
  // Skip the odd letter in whichever side is longer, or in both.
  let a = same + (difference >= 0 ? 1 : 0);
  let b = same + (difference <= 0 ? 1 : 0);
  while (a < length && codes[start + a] === wanted[b]) {
    a++;
    b++;
  }
  return a === length && b === wanted.length;
}

function remember<K, V>(map: Map<K, V>, key: K, make: () => V): V {
  let value = map.get(key);
  if (value === undefined) map.set(key, (value = make()));
  return value;
}
