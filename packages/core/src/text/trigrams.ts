import { compareWords } from '../util.ts';

/** How many trigrams a profile holds: enough to tell languages apart in a few lines of text. */
export const PROFILE_SIZE = 300;

/** Everything that is not part of a word becomes one space; capitals do not matter. */
export function lettersOnly(text: string): string {
  return ` ${text.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{M}\u200c\u200d'’ʼʻ]+/gu, ' ').trim()} `;
}

/**
 * Visits three characters in a row, for every place in `letters` (the result of `lettersOnly`). A
 * space marks the start or end of a word; trigrams that reach from one word into the next say little.
 */
export function forEachTrigram(letters: string, visit: (trigram: string) => void): void {
  if (/[\ud800-\udfff]/.test(letters)) {
    const chars = [...letters];
    for (let i = 2; i < chars.length; i++) {
      if (chars[i - 1] !== ' ') visit(chars.slice(i - 2, i + 1).join(''));
    }
    return;
  }
  for (let i = 2; i < letters.length; i++) {
    if (letters.charCodeAt(i - 1) !== 0x20) visit(letters.slice(i - 2, i + 1));
  }
}

export function countTrigrams(texts: Iterable<string>): Map<string, number> {
  const counts = new Map<string, number>();
  for (const text of texts) {
    forEachTrigram(lettersOnly(text), (trigram) => counts.set(trigram, (counts.get(trigram) ?? 0) + 1));
  }
  return counts;
}

/** The most frequent trigrams in order, written one after the other. Each is exactly three characters. */
export function makeProfile(counts: ReadonlyMap<string, number>): string {
  return [...counts]
    .sort(([a, x], [b, y]) => y - x || compareWords(a, b))
    .slice(0, PROFILE_SIZE)
    .map(([trigram]) => trigram)
    .join('');
}
