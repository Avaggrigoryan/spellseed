/** Stands before the first and after the last letter of a word. */
export const EDGE = 0;
/** Shared by everything past the 65,000th distinct letter. Only hostile input gets there. */
const OVERFLOW = 1;

/**
 * Words respelled so that every code point is one UTF-16 unit. All later steps can then slice and
 * compare strings directly, and letters outside the BMP need no special care.
 *
 * An accent or vowel sign that is a code point of its own stays a unit of its own. It is one key on
 * the keyboard, so it is also what one slip gets wrong, and letter statistics over whole syllables
 * would be far too thin: Hindi has about 60 signs but many hundreds of combinations.
 */
export interface CodedWords {
  coded: string[];
  /** The letter behind each code. */
  letters: string[];
}

export function codeWords(words: readonly string[]): CodedWords {
  const letters: string[] = ['', ''];
  const codes = new Map<string, number>();
  const coded = words.map((word) => {
    let out = '';
    for (const letter of word) {
      let code = codes.get(letter);
      if (code === undefined) {
        code = letters.length < 0xffff ? letters.length : OVERFLOW;
        if (code !== OVERFLOW) letters.push(letter);
        codes.set(letter, code);
      }
      out += String.fromCharCode(code);
    }
    return out;
  });
  return { coded, letters };
}

/** Readable text for part of a coded word, widened so that no letter is cut off from its accents. */
export function decode(coded: string, letters: readonly string[], start = 0, end = coded.length): string {
  const isMark = (at: number): boolean => /^\p{M}/u.test(letters[coded.charCodeAt(at)] ?? '');
  while (start > 0 && isMark(start)) start--;
  while (end < coded.length && isMark(end)) end++;
  let out = '';
  for (let i = start; i < end; i++) out += letters[coded.charCodeAt(i)] ?? '';
  return out;
}
