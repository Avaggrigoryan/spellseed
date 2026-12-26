import type { Lexicon, Suspicion, WordEntry, WordState } from '../types.ts';
import { compareWords } from '../util.ts';

export interface SimilarWords {
  /** What the words have in common. */
  letters: string;
  /** Entry ids, most suspicious first. */
  ids: number[];
}

/**
 * After a word was refused: other words, not decided yet, that contain the same odd letters, so that
 * they can be refused in one go. Null when the word had no odd letters or nothing else has them.
 *
 * Automatically accepted words are offered too: if the letters are wrong, they slipped through.
 */
export function similarDecisions(
  lexicon: Lexicon,
  suspicions: readonly Suspicion[],
  states: readonly WordState[],
  id: number,
  limit = 100,
): SimilarWords | null {
  let best: SimilarWords | null = null;
  for (const reason of suspicions[id]?.reasons ?? []) {
    if (reason.kind !== 'odd-letters' && reason.kind !== 'repeated-letter') continue;
    const { letters } = reason;
    const ids = wordsWith(lexicon, letters)
      .filter((e) => e.id !== id && (states[e.id] === 'open' || states[e.id] === 'auto' || states[e.id] === 'later'))
      .sort((a, b) => suspicions[b.id]!.score - suspicions[a.id]!.score || b.count - a.count || compareWords(a.key, b.key))
      .slice(0, limit)
      .map((e) => e.id);
    if (ids.length > 0 && (best === null || ids.length > best.ids.length)) best = { letters, ids };
  }
  return best;
}

const found = new WeakMap<Lexicon, Map<string, readonly WordEntry[]>>();

/** The words with these letters. Remembered, because one word after the other is asked about, often with the same ones. */
function wordsWith(lexicon: Lexicon, letters: string): readonly WordEntry[] {
  const known = found.get(lexicon) ?? new Map<string, readonly WordEntry[]>();
  found.set(lexicon, known);
  let words = known.get(letters);
  if (!words) {
    const { entries } = lexicon;
    words = entries.filter((e) => containsLetters(e.key, letters));
    // Letters found in more than one word in fifty are part of the language; what was odd about them
    // was the place, for example a word ending in "mb", and that does not carry over.
    if (words.length > Math.max(20, entries.length / 50)) words = [];
    known.set(letters, words);
  }
  return words;
}

/** Like includes(), but "e" is not found in an "e" that carries an accent of its own. */
function containsLetters(word: string, letters: string): boolean {
  for (let at = word.indexOf(letters); at >= 0; at = word.indexOf(letters, at + 1)) {
    if (!/^\p{M}/u.test(word.slice(at + letters.length))) return true;
  }
  return false;
}
