import { EDGE } from './letters.ts';

/**
 * How well letters follow each other in this language, learned from the project's own words.
 * Works on coded words (letters.ts).
 */
export interface LetterModel {
  /**
   * Surprise in bits for every letter of the word given the two before it, plus one value for the
   * word ending where it does. The word's own share in the training is taken out first: otherwise
   * every rare word would vouch for its own odd spelling.
   */
  surprises(id: number): number[];
  /**
   * The shortest run of letters ending at a surprising place that explains the surprise: one letter
   * the language hardly uses, two that do not go together, otherwise three. Half-open range.
   */
  oddPiece(id: number, at: number): [start: number, end: number];
}

const BOUNDARY = String.fromCharCode(EDGE);

/** A letter is unusual by itself when fewer than one letter in this many is it. */
const RARE_LETTER = 2000;
/** Two letters do not go together when the second follows the first less often than this. */
const RARE_PAIR = 200;

/**
 * @param weights how much each word counts in training. Zero is allowed.
 */
export function trainLetters(coded: readonly string[], weights: ArrayLike<number>, alphabetSize: number): LetterModel {
  // Contexts get running numbers so that all map keys stay small integers.
  const contextIds = new Map<number, number>();
  const pairs = new Map<number, number>();
  const triples = new Map<number, number>();
  const pairTotals: number[] = [];
  const pairKinds: number[] = [];
  const singles = new Float64Array(alphabetSize);
  const singleTotals = new Float64Array(alphabetSize);
  const singleKinds = new Uint32Array(alphabetSize);
  let total = 0;

  const contextOf = (a: number, b: number): number => contextIds.get(a * alphabetSize + b) ?? -1;

  for (let id = 0; id < coded.length; id++) {
    const w = weights[id]!;
    if (w <= 0) continue;
    const word = coded[id]! + BOUNDARY;
    let a = EDGE;
    let b = EDGE;
    for (let i = 0; i < word.length; i++) {
      const c = word.charCodeAt(i);
      let context = contextOf(a, b);
      if (context < 0) {
        context = pairTotals.length;
        contextIds.set(a * alphabetSize + b, context);
        pairTotals.push(0);
        pairKinds.push(0);
      }
      const triple = context * alphabetSize + c;
      const seen3 = triples.get(triple);
      if (seen3 === undefined) pairKinds[context]!++;
      triples.set(triple, (seen3 ?? 0) + w);
      pairTotals[context]! += w;
      const pair = b * alphabetSize + c;
      const seen2 = pairs.get(pair);
      if (seen2 === undefined) singleKinds[b]!++;
      pairs.set(pair, (seen2 ?? 0) + w);
      singleTotals[b]! += w;
      singles[c]! += w;
      total += w;
      a = b;
      b = c;
    }
  }

  return {
    surprises(id) {
      const own = weights[id]!;
      const word = coded[id]! + BOUNDARY;
      const out: number[] = new Array(word.length);
      let a = EDGE;
      let b = EDGE;
      for (let i = 0; i < word.length; i++) {
        const c = word.charCodeAt(i);
        // Witten-Bell: trust a context in proportion to how often it was seen, against how many
        // different letters followed it, and fall back on the shorter context for the rest.
        const p1 = (Math.max(0, singles[c]! - own) + 1 / alphabetSize) / (Math.max(0, total - own) + 1);
        const n2 = Math.max(0, singleTotals[b]! - own);
        const k2 = Math.max(1, singleKinds[b]!);
        const p2 = (Math.max(0, (pairs.get(b * alphabetSize + c) ?? 0) - own) + k2 * p1) / (n2 + k2);
        const context = contextOf(a, b);
        const n3 = Math.max(0, (pairTotals[context] ?? 0) - own);
        const k3 = Math.max(1, pairKinds[context] ?? 1);
        const c3 = Math.max(0, (triples.get(context * alphabetSize + c) ?? 0) - own);
        const p3 = (c3 + k3 * p2) / (n3 + k3);
        out[i] = -Math.log2(p3);
        a = b;
        b = c;
      }
      return out;
    },
    oddPiece(id, at) {
      const own = weights[id]!;
      const word = coded[id]!;
      // The surprise may be that the word stops here; then its last letters are what looks odd.
      if (at >= word.length) return [Math.max(0, word.length - 2), word.length];
      const c = word.charCodeAt(at);
      if ((singles[c]! - own) * RARE_LETTER < total) return [at, at + 1];
      if (at === 0) return [0, Math.min(2, word.length)];
      const b = word.charCodeAt(at - 1);
      const together = (pairs.get(b * alphabetSize + c) ?? 0) - own;
      return [together * RARE_PAIR < singleTotals[b]! ? at - 1 : Math.max(0, at - 2), at + 1];
    },
  };
}
