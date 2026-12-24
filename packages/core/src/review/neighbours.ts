/**
 * Finds words that are one edit apart (a letter added, dropped, changed, or two neighbours swapped)
 * without comparing all pairs: two such words always share a string once at most one letter is taken
 * out of each of them.
 *
 * Works on coded words (letters.ts), where one unit is one letter or accent.
 */
export interface NeighbourIndex {
  /** Visits every indexed word that is exactly one edit away from `word` and has at least `minCount` occurrences. */
  each(word: string, minCount: number, visit: (id: number, edit: Edit) => void): void;
}

export interface Edit {
  /** Where the words start to differ. */
  at: number;
  /** The differing piece of each word; one of them is empty when a letter was added or dropped. */
  from: string;
  to: string;
}

/** Longer runs are not words anyone would proof-read. */
const MAX_LENGTH = 64;

/** @param ids which words can be found, as indexes into `coded` and `counts`. */
export function indexNeighbours(coded: readonly string[], counts: ArrayLike<number>, ids: readonly number[]): NeighbourIndex {
  const listed = ids.filter((id) => coded[id]!.length <= MAX_LENGTH).sort((a, b) => counts[a]! - counts[b]!);
  const links = listed.reduce((sum, id) => sum + coded[id]!.length + 1, 0);
  // A hash table with chains, kept in typed arrays: a million short-lived strings would take ten
  // times as long. Only hashes are stored; two strings that happen to share one cost a needless
  // comparison and nothing else. The most frequent word was added last, so it comes first in its chain.
  let size = 1024;
  while (size < links) size *= 2;
  const head = new Int32Array(size).fill(-1);
  const next = new Int32Array(links);
  const owner = new Int32Array(links);
  const keys = new Int32Array(links);
  const hashes = new Int32Array(MAX_LENGTH + 1);
  let link = 0;
  for (const id of listed) {
    const n = hashWithoutOneLetter(coded[id]!, hashes);
    for (let i = 0; i < n; i++, link++) {
      const slot = hashes[i]! & (size - 1);
      keys[link] = hashes[i]!;
      owner[link] = id;
      next[link] = head[slot]!;
      head[slot] = link;
    }
  }

  /** The last word that looked at each indexed word, so that none is visited twice. */
  const visitor = new Int32Array(coded.length);
  let turn = 0;
  return {
    each(word, minCount, visit) {
      if (word.length > MAX_LENGTH) return;
      turn++;
      const n = hashWithoutOneLetter(word, hashes);
      for (let i = 0; i < n; i++) {
        for (let at = head[hashes[i]! & (size - 1)]!; at >= 0; at = next[at]!) {
          const id = owner[at]!;
          if (counts[id]! < minCount) break;
          if (keys[at] !== hashes[i] || visitor[id] === turn) continue;
          visitor[id] = turn;
          const edit = editBetween(word, coded[id]!);
          if (edit) visit(id, edit);
        }
      }
    },
  };
}

/** Working space for hashWithoutOneLetter: hash of the first i letters. */
const before = new Int32Array(MAX_LENGTH + 1);

/**
 * Hashes of the word itself and of every result of taking one letter out, written to `out`.
 * Returns how many. With a polynomial hash each of them can be put together from the part before
 * and the part after the missing letter.
 */
function hashWithoutOneLetter(word: string, out: Int32Array): number {
  const BASE = 0x01000193;
  const length = word.length;
  for (let i = 0; i < length; i++) before[i + 1] = Math.imul(before[i]!, BASE) + word.charCodeAt(i) + 1;
  let n = 0;
  out[n++] = mix(before[length]!);
  let after = 0;
  let power = 1;
  for (let i = length - 1; i >= 0; i--) {
    const code = word.charCodeAt(i);
    // Taking out either letter of "ll" gives the same string.
    if (i === 0 || word.charCodeAt(i - 1) !== code) out[n++] = mix((Math.imul(before[i]!, power) + after) | 0);
    after = (after + Math.imul(code + 1, power)) | 0;
    power = Math.imul(power, BASE);
  }
  return n;
}

/** Spreads the hash over all bits, because the table uses only the lowest ones. */
function mix(hash: number): number {
  let h = Math.imul(hash ^ (hash >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return h ^ (h >>> 16);
}

/** The single edit that turns `a` into `b`, or null when they are equal or further apart. */
export function editBetween(a: string, b: string): Edit | null {
  if (Math.abs(a.length - b.length) > 1 || a === b) return null;
  const shorter = Math.min(a.length, b.length);
  let at = 0;
  while (at < shorter && a.charCodeAt(at) === b.charCodeAt(at)) at++;
  let tail = 0;
  while (tail < shorter - at && a.charCodeAt(a.length - 1 - tail) === b.charCodeAt(b.length - 1 - tail)) tail++;
  const from = a.slice(at, a.length - tail);
  const to = b.slice(at, b.length - tail);
  if (from.length <= 1 && to.length <= 1) return { at, from, to };
  const swapped = from.length === 2 && to.length === 2 && from[0] === to[1] && from[1] === to[0];
  return swapped ? { at, from, to } : null;
}
