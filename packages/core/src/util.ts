/** Small helpers with no locale, clock or randomness hidden inside. */

/** Orders by Unicode code point, so the result is the same on every machine. */
export function compareWords(a: string, b: string): number {
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) {
    let x = a.charCodeAt(i);
    let y = b.charCodeAt(i);
    if (x === y) continue;
    // Surrogates sort above the rest of the BMP, as code points do.
    if (x >= 0xd800 && y >= 0xd800) {
      x = x >= 0xe000 ? x - 0x800 : x + 0x2000;
      y = y >= 0xe000 ? y - 0x800 : y + 0x2000;
    }
    return x - y;
  }
  return a.length - b.length;
}

/** Seeded generator (mulberry32). Returns numbers in [0, 1). */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type Casing = 'default' | 'turkic' | 'none';

export function lowerCase(text: string, casing: Casing): string {
  if (casing === 'none') return text;
  return casing === 'turkic' ? text.toLocaleLowerCase('tr') : text.toLowerCase();
}

/** In NFC like all words. The small letters of İ are two characters, and the capital of those would be two as well. */
export function upperCase(text: string, casing: Casing): string {
  if (casing === 'none') return text;
  return (casing === 'turkic' ? text.toLocaleUpperCase('tr') : text.toUpperCase()).normalize('NFC');
}

/** First character upper case, the rest untouched. */
export const titleCase = (text: string, casing: Casing): string => changeFrom(0, text, (letter) => upperCase(letter, casing));

/** What stands before the first letter with a capital and has none itself: the ʻokina or another apostrophe, a click like ǂ. */
const IN_FRONT = /^(?:['’‘ʼʻ`´′ꞌꞋ]|\p{Lo}|\p{Lm})+(?=[\p{Lu}\p{Lt}\p{Ll}])/u;

/** Changes the first letter of a word. What has no capital in front of it stays as it is. */
export const changeFirst = (word: string, change: (letter: string) => string): string =>
  changeFrom(IN_FRONT.exec(word)?.[0].length ?? 0, word, change);

function changeFrom(place: number, word: string, change: (letter: string) => string): string {
  const [first] = word.slice(place);
  return first === undefined ? word : (word.slice(0, place) + change(first) + word.slice(place + first.length)).normalize('NFC');
}

/** A word as it begins a sentence: "Water", "ʻOhana", "ǂGao". */
export const capitalized = (word: string, casing: Casing): string => changeFirst(word, (letter) => upperCase(letter, casing));

/** Made when it is needed: a browser without it must get as far as saying so. */
let segmenter: Intl.Segmenter | undefined;

/** Splits into what readers see as single characters: a letter with its accents stays whole. */
export function characters(text: string): string[] {
  // Fast path: nothing here can combine.
  if (/^[\u0020-\u024f]*$/.test(text)) return text.split('');
  segmenter ??= new Intl.Segmenter('und', { granularity: 'grapheme' });
  return Array.from(segmenter.segment(text), (s) => s.segment);
}
