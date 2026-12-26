import type { WordEntry } from '../types.ts';
import { lowerCase, seededRandom, titleCase, type Casing } from '../util.ts';

const MIN_LETTERS = 4;
/** Enough to pin the share down to well under one percentage point. */
const TRIES = 10_000;

const LETTER = /\p{L}/u;
const MARK = /\p{M}/u;
/** A letter with everything written on it. */
const WITH_MARKS = /\P{M}\p{M}*/gu;

/** Draws a letter or an accent as often as it is used in the text. */
class Alphabet {
  private readonly chars: string[];
  private readonly upTo: number[] = [];

  constructor(weights: Map<string, number>) {
    this.chars = [...weights.keys()];
    let sum = 0;
    for (const weight of weights.values()) this.upTo.push((sum += weight));
  }

  draw(random: () => number): string {
    const at = random() * (this.upTo.at(-1) ?? 0);
    return this.chars[firstAbove(this.upTo, at)] ?? '';
  }
}

/** Index of the first value greater than `x` in an ascending list. */
function firstAbove(ascending: ArrayLike<number>, x: number): number {
  let low = 0;
  let high = ascending.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (ascending[middle]! > x) high = middle;
    else low = middle + 1;
  }
  return low;
}

/** Counts letters and not characters: "ẹ̀tọ́" has five characters and three letters. */
function isLongEnough(word: string): boolean {
  return (word.match(/\p{L}/gu)?.length ?? 0) >= MIN_LETTERS;
}

/**
 * Makes one-letter mistakes of the kind fingers make: two neighbours swapped, a letter dropped,
 * added or changed, each equally often. Letters come up as often as in the text. An accent that is a
 * character of its own can be dropped or changed by itself, because that is one key and one
 * mistake, and a hard one to catch.
 */
export function typoMaker(entries: Iterable<Pick<WordEntry, 'key' | 'count'>>, casing: Casing, random: () => number): (word: string) => string | null {
  const letterWeights = new Map<string, number>();
  const markWeights = new Map<string, number>();
  for (const { key, count } of entries) {
    for (const char of key) {
      const weights = LETTER.test(char) ? letterWeights : MARK.test(char) ? markWeights : null;
      weights?.set(char, (weights.get(char) ?? 0) + count);
    }
  }
  const letters = new Alphabet(letterWeights);
  const marks = new Alphabet(markWeights);
  const below = (n: number): number => Math.floor(random() * n);
  const put = (list: string[], at: number, text: string): string[] => list.map((old, index) => (index === at ? text : old));

  /** `units` are letters with their marks. Null when the dice pick something that is not a letter. */
  const slip = (units: string[]): string[] | null => {
    const kind = below(4);
    if (kind === 0) {
      const at = below(units.length - 1);
      if (!LETTER.test(units[at]!) || !LETTER.test(units[at + 1]!)) return null;
      return [...units.slice(0, at), units[at + 1]!, units[at]!, ...units.slice(at + 2)];
    }
    if (kind === 1) {
      const at = below(units.length + 1);
      return [...units.slice(0, at), letters.draw(random), ...units.slice(at)];
    }
    const at = below(units.length);
    const [letter, ...accents] = units[at]!;
    if (!LETTER.test(letter!)) return null;
    const accent = below(accents.length + 1) - 1;
    if (accent < 0) return put(units, at, kind === 2 ? '' : letters.draw(random) + accents.join(''));
    return put(units, at, letter + put(accents, accent, kind === 2 ? '' : marks.draw(random)).join(''));
  };

  return (word) => {
    if (!isLongEnough(word)) return null;
    const lower = lowerCase(word, casing);
    // The capital of a name is put back afterwards, or "aPris" would be an easy catch.
    const capital = word !== lower && word === titleCase(lower, casing);
    const right = capital ? lower : word;
    const units = right.match(WITH_MARKS) ?? [];
    // Swapping "ll" or changing a letter to itself is no mistake, so try again.
    for (let attempt = 0; attempt < 20; attempt++) {
      const wrong = slip(units)?.join('').normalize('NFC');
      if (wrong && wrong !== right) return capital ? titleCase(wrong, casing) : wrong;
    }
    return null;
  };
}

/**
 * Share of made-up mistakes that get caught. Mistakes are made only in words the dictionary knows, in
 * proportion to how often each word is written: in an unknown word everything is underlined, so
 * counting those would reward an empty dictionary with full marks.
 */
export function typosCaught(
  known: readonly Pick<WordEntry, 'word' | 'key' | 'count'>[],
  alphabet: Iterable<Pick<WordEntry, 'key' | 'count'>>,
  accepts: (word: string) => boolean,
  casing: Casing,
  seed: number,
): number {
  const random = seededRandom(seed);
  const misspell = typoMaker(alphabet, casing, random);
  // Short words are left out before drawing, or half of the draws would be wasted on them.
  const words = known.filter(({ word }) => isLongEnough(word));
  const upTo = new Float64Array(words.length);
  let sum = 0;
  words.forEach((entry, i) => (upTo[i] = sum += entry.count));
  if (sum === 0) return 0;
  let made = 0;
  let caught = 0;
  for (let i = 0; i < TRIES; i++) {
    const wrong = misspell(words[firstAbove(upTo, random() * sum)]!.word);
    if (wrong === null) continue;
    made++;
    if (!accepts(wrong)) caught++;
  }
  return made ? caught / made : 0;
}
