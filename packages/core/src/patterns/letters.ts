/**
 * Splitting words into the units a writer would call letters.
 *
 * An accent always stays with its letter (ẹ́ is one unit). The dependent vowel signs of Indic scripts and
 * Thaana are units of their own, although Unicode counts them as marks too: in Hindi लड़का → लड़के only the
 * vowel changes, and a rule that had to carry the consonant along would fit only words ending in क.
 *
 * Written with character properties rather than Intl.Segmenter, whose answer for Indic clusters differs
 * between Unicode versions, because the same text must give the same rules on every machine.
 */
const VOWEL_SIGN =
  '(?!\\p{Script=Inherited}|\\p{Script=Arabic}|\\p{Script=Hebrew}|\\p{Script=Syriac})(?=\\p{Alphabetic})\\p{M}';
const LETTER = new RegExp(`(?:\\P{M}|${VOWEL_SIGN}|^\\p{M})(?:(?!${VOWEL_SIGN})[\\p{M}\\u200d])*`, 'gu');
const NEEDS_CARE = /[\p{M}\u200d\u{10000}-\u{10ffff}]/u;
const STARTS_INSIDE_LETTER = new RegExp(`^(?!${VOWEL_SIGN})[\\p{M}\\u200d]`, 'u');

export function letters(word: string): string[] {
  if (!NEEDS_CARE.test(word)) return word.split('');
  return word.match(LETTER) ?? [];
}

/** True when cutting just before `rest` would tear an accent off its letter. */
export function startsInsideLetter(rest: string): boolean {
  // Nothing below U+0300 is a mark, which settles nearly every call without the expensive test.
  return rest.length > 0 && rest.charCodeAt(0) >= 0x300 && STARTS_INSIDE_LETTER.test(rest);
}
