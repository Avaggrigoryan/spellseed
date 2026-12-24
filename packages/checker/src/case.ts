/**
 * Capital letters the way Hunspell 1.7 sees them, which is not the way JavaScript does.
 *
 * Hunspell's tables stop at Unicode 4.1 and map one letter to one letter. Newer capitals (Ʉ, Ʌ, Ƀ, ẞ, Cherokee,
 * Georgian Mtavruli and others) are letters without a partner to it. The ranges below were measured by asking
 * Hunspell about every character; `test/case.test.ts` asks again.
 */

/** Ranges that hold no capital Hunspell knows. Runs over unassigned code points, so newer Unicode versions change nothing. */
const UNPAIRED =
  /[\u023a\u023e\u0243-\u037f\u03cf\u03fd-\u03ff\u04c0\u04fa-\u04fe\u0510-\u052e\u10c7-\u1cbf\u1e9e\u1efa-\u1efe\u2132-\u24cf\u2c2f-\u2c7f\u2ceb-\ua7f5]/;

/** A pair in Unicode 4.1. Today ʔ has no capital and Ɂ belongs to ɂ. */
const GLOTTAL_CAPITAL = '\u0241';
const GLOTTAL_SMALL = '\u0294';

function findLower(letter: string): string {
  if (letter === 'İ') return 'i';
  if (letter === GLOTTAL_CAPITAL) return GLOTTAL_SMALL;
  const small = letter.toLowerCase();
  return small.length > 1 || UNPAIRED.test(letter) ? letter : small;
}

function findUpper(letter: string): string {
  if (letter === GLOTTAL_SMALL) return GLOTTAL_CAPITAL;
  // Greek letters with iota subscript: JavaScript writes the iota out, Hunspell has the one-letter capitals.
  if (/[\u1f80-\u1f87\u1f90-\u1f97\u1fa0-\u1fa7]/.test(letter)) return String.fromCharCode(letter.charCodeAt(0) + 8);
  if (/[\u1fb3\u1fc3\u1ff3]/.test(letter)) return String.fromCharCode(letter.charCodeAt(0) + 9);
  const capital = letter.toUpperCase();
  // ɂ and the Cyrillic variants at U+1C80 lead to a capital that does not lead back.
  return capital.length > 1 || UNPAIRED.test(capital) || /[\u0242\u1c80-\u1c88]/.test(letter) ? letter : capital;
}

/** The questions above are slow to answer and always the same. */
function remembered(find: (letter: string) => string): (letter: string) => string {
  const answers = new Map<string, string>();
  return (letter) => {
    let answer = answers.get(letter);
    if (answer === undefined) answers.set(letter, (answer = find(letter)));
    return answer;
  };
}

const anyLower = remembered(findLower);
const anyUpper = remembered(findUpper);

const lowerLetter = (letter: string, turkic: boolean) => (turkic && letter === 'I' ? 'ı' : anyLower(letter));
const upperLetter = (letter: string, turkic: boolean) => (turkic && letter === 'i' ? 'İ' : anyUpper(letter));

/** Where Hunspell looks at capitals, a word ends at the first character beyond U+FFFF, with a mark for the lost rest. */
function legible(word: string): string {
  const end = word.search(/[\ud800-\udfff]/);
  return end < 0 ? word : word.slice(0, end) + '\ufffd';
}

export function lower(text: string, turkic: boolean): string {
  let out = '';
  for (const letter of legible(text)) out += lowerLetter(letter, turkic);
  return out;
}

/** First letter as a capital, all others small. */
export function initial(text: string, turkic: boolean): string {
  const small = lower(text, turkic);
  return small && upperLetter(small[0]!, turkic) + small.slice(1);
}

export const NONE = 0;
export const INITIAL = 1;
export const ALL = 2;
export const MIXED = 3;

/** How a word uses capitals. The same in Turkic languages, where i and ı pair up differently but both have a capital. */
export function capitals(word: string): number {
  if (word === word.toLowerCase()) return NONE;
  const letters = legible(word);
  let count = 0;
  let caseless = 0;
  for (const letter of letters) {
    if (anyLower(letter) !== letter) count++;
    else if (anyUpper(letter) === letter) caseless++;
  }
  if (count === 0) return NONE;
  if (count === 1 && anyLower(letters[0]!) !== letters[0]) return INITIAL;
  return count + caseless === letters.length ? ALL : MIXED;
}
