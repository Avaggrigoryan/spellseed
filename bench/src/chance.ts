import { seededRandom } from '@spellseed/core';
import type { Sentence } from './treebank.ts';

/** The same seed gives the same order. */
export function shuffled<T>(items: readonly T[], seed: number): T[] {
  const out = [...items];
  const random = seededRandom(seed);
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

const PASSAGE_WORDS = 500;

export interface CountedSentence extends Sentence {
  words: number;
}

/** Cuts text into passages of about 500 words. Neighbouring sentences stay together, as in the pages somebody would bring. */
export function passagesOf(sentences: readonly CountedSentence[]): CountedSentence[][] {
  const passages: CountedSentence[][] = [];
  let words = Infinity;
  for (const sentence of sentences) {
    if (words >= PASSAGE_WORDS || sentence.document !== passages.at(-1)?.at(-1)?.document) {
      passages.push([]);
      words = 0;
    }
    passages.at(-1)!.push(sentence);
    words += sentence.words;
  }
  return passages;
}

/** Passages from all over the text, up to the sentence that completes the wanted number of words. */
export function sampleOf(passages: readonly CountedSentence[][], words: number, seed: number): CountedSentence[] {
  const sample: CountedSentence[] = [];
  let taken = 0;
  for (const sentence of shuffled(passages, seed).flat()) {
    if (taken >= words) break;
    sample.push(sentence);
    taken += sentence.words;
  }
  return sample;
}

const DRAWS = 1000;

export interface Range {
  low: number;
  high: number;
}

/**
 * How far a share could have come out otherwise with other text of the same kind: the middle 95 % of
 * 1,000 test texts put together by drawing passages from the real one (a bootstrap).
 */
export function rangeOf(passages: readonly { known: number; words: number }[], seed = 1): Range {
  const random = seededRandom(seed);
  const shares = Array.from({ length: DRAWS }, () => {
    let known = 0;
    let words = 0;
    for (let i = 0; i < passages.length; i++) {
      const passage = passages[Math.floor(random() * passages.length)]!;
      known += passage.known;
      words += passage.words;
    }
    return known / words;
  }).sort((a, b) => a - b);
  return { low: round(shares[Math.floor(DRAWS * 0.025)]!), high: round(shares[Math.ceil(DRAWS * 0.975) - 1]!) };
}

/** Shares are kept to a hundredth of a per cent, which is already finer than they are certain. */
export const round = (share: number): number => Math.round(share * 1e4) / 1e4;

export const mean = (values: readonly number[]): number => values.reduce((sum, value) => sum + value, 0) / values.length;
