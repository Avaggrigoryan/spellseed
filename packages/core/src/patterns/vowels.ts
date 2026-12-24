/** Above this many different letters the script is a syllabary or worse, where the question is moot. */
const MAX_ALPHABET = 4096;

/**
 * Finds the vowels of a writing system from its words alone (Sukhotin's method, 1962): vowels and
 * consonants tend to alternate, so the letter with the most neighbours is a vowel, then the next one
 * once the first is accounted for, and so on.
 *
 * Doing it this way means no list of vowels per language, and letters nobody foresaw work too.
 *
 * @param codes    all words one after the other, letters as numbers from 0
 * @param offsets  where each word starts in `codes`, plus the end of the last one
 * @returns 1 for every letter that is a vowel
 */
export function findVowels(codes: Uint16Array, offsets: Uint32Array, alphabetSize: number): Uint8Array {
  const vowels = new Uint8Array(alphabetSize);
  if (alphabetSize > MAX_ALPHABET) return vowels;

  const pairs = new Map<number, number>();
  for (let word = 0; word + 1 < offsets.length; word++) {
    for (let at = offsets[word]! + 1; at < offsets[word + 1]!; at++) {
      const a = codes[at - 1]!;
      const b = codes[at]!;
      if (a === b) continue;
      const pair = a < b ? a * MAX_ALPHABET + b : b * MAX_ALPHABET + a;
      pairs.set(pair, (pairs.get(pair) ?? 0) + 1);
    }
  }

  const sums = new Float64Array(alphabetSize);
  const neighbours: [letter: number, count: number][][] = Array.from({ length: alphabetSize }, () => []);
  for (const [pair, count] of pairs) {
    const a = Math.floor(pair / MAX_ALPHABET);
    const b = pair % MAX_ALPHABET;
    sums[a]! += count;
    sums[b]! += count;
    neighbours[a]!.push([b, count]);
    neighbours[b]!.push([a, count]);
  }

  for (;;) {
    let best = -1;
    for (let i = 0; i < alphabetSize; i++) {
      if (!vowels[i] && sums[i]! > (best < 0 ? 0 : sums[best]!)) best = i;
    }
    if (best < 0) return vowels;
    vowels[best] = 1;
    for (const [other, count] of neighbours[best]!) sums[other]! -= 2 * count;
  }
}
