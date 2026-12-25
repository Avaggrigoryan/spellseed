import { letters } from '../patterns/letters.ts';
import { APOSTROPHES, characterTable, EDGE, IGNORED, INNER, LETTER } from '../text/characters.ts';
import { scriptOfTag } from '../text/language.ts';
import { PALOCHKA, PALOCHKA_STAND_INS, SMALL_PALOCHKA, usesPalochka } from '../text/scripts.ts';
import type { LanguageSettings } from '../types.ts';
import { compareWords, lowerCase, upperCase } from '../util.ts';

/** Letters with how often they occur; an accent stays with its letter. */
export type LetterCounts = Map<string, number>;

export function countLetters(counts: LetterCounts, text: string, times = 1): void {
  for (const letter of letters(text)) counts.set(letter, (counts.get(letter) ?? 0) + times);
}

function byFrequency(counts: LetterCounts): string[] {
  return [...counts].sort(([a, m], [b, n]) => n - m || compareWords(a, b)).map(([letter]) => letter);
}

/** For TRY: every character that can be missing from a misspelled word, most frequent first. */
export function tryCharacters(counts: LetterCounts): string {
  const characters: LetterCounts = new Map();
  for (const [letter, count] of counts) for (const char of letter) characters.set(char, (characters.get(char) ?? 0) + count);
  return byFrequency(characters).join('');
}

/**
 * Letters that Unicode does not take apart but that people type as a plainer one, because it is all their
 * keyboard has. Pairs of the letter and its plain partner.
 */
const PLAINER = new Map(
  (
    'ɓb ƀb ɗd ɖd đd ðd ɛe əe ǝe ɇe ƒf ɠg ǥg ɣg ħh ɦh ɨi ɩi ıi ɪi ɉj ƙk łl ƚl ɫl ɬl ƛl ɱm ŋn ɲn ɳn ƞn ɔo øo ɵo ƥp ʠq ɍr ɽr ʃs ʂs ŧt ƭt ʈt ' +
    'ʉu ʊu ɯu ʋv ⱱv ⱳw ƴy ɏy ƶz ʒz ʐz ' +
    'ғг ҕг ґг ӷг җж ҙз ӡз қк ҡк ҝк ӄк ҟк ӆл ԓл ӎм ңн ҥн ӈн ӊн өо ҫс ҭт үу ұу ҳх һх ӽх ҵц ҷч ҹч ҽч ҿч әа ӕа єе іи ' +
    'ςσ ' +
    'ىي یي ېي ێي ےي کك ڪك ګك ەه ھه ہه ةه ڭك ڤف ڕر ڵل ۆو ۇو ۋو'
  )
    .split(' ')
    .map((pair) => [...pair] as [string, string]),
);

/** The letter without accents, hooks and strokes. */
function plainLetter(letter: string): string {
  const [first = ''] = letter.normalize('NFD');
  return PLAINER.get(first) ?? first;
}

/** For MAP: groups like "eéẹ", so that a wrong or forgotten accent counts as a small mistake. */
export function relatedLetters(counts: LetterCounts): string[] {
  const groups = new Map<string, string[]>();
  for (const letter of byFrequency(counts)) {
    const plain = plainLetter(letter);
    if (!/^\p{L}/u.test(plain)) continue;
    // The plain letter leads its group even when the language does not use it: it is what people type instead.
    const group = groups.get(plain) ?? [plain];
    if (letter !== plain) group.push(letter);
    groups.set(plain, group);
  }
  return [...groups.values()]
    .filter((group) => group.length > 1)
    .sort(([a = ''], [b = '']) => compareWords(a, b))
    .map((group) => group.map((letter) => ([...letter].length > 1 ? `(${letter})` : letter)).join(''));
}

/** Longer runs of marks than this are not turned around in every order; there would be thousands. */
const MOST_MARKS = 4;
const MOST_CONVERSIONS = 5000;

/**
 * What people type for a palochka in a dictionary that has some: few keyboards know this letter. Without this, a text is
 * underlined all over although the program itself reads it well.
 */
export function palochkaConversions(words: Iterable<string>, { tag }: LanguageSettings): [from: string, to: string][] {
  if (!usesPalochka(tag)) return [];
  const used = new Set<string>();
  for (const word of words) for (const char of word) used.add(char);
  if (!used.has(PALOCHKA)) return [];
  // A letter that some word needs as it is, such as the I of a foreign name, has to be left alone.
  const isFree = (char: string) => ![char, lowerCase(char, 'default'), upperCase(char, 'default')].some((form) => used.has(form));
  return [SMALL_PALOCHKA, ...[...PALOCHKA_STAND_INS].filter(isFree)].map((char) => [char, PALOCHKA]);
}

/**
 * For ICONV: what programs may send for the characters of this language, and how the dictionary spells it.
 * Word processors pass text on as it was typed, with apostrophes of all kinds and accents in any order.
 */
export function inputConversions(
  counts: LetterCounts,
  language: LanguageSettings,
  clean: (word: string) => string,
  more: readonly [from: string, to: string][] = [],
): [from: string, to: string][] {
  const conversions = new Map<string, string>(more);
  for (const char of APOSTROPHES) {
    // Asking the cleaner keeps this in step with what happened to the words themselves.
    const spelled = clean(char);
    if (spelled !== char && spelled !== '') conversions.set(char, spelled);
  }
  const composed = composedLetters();
  for (const letter of byFrequency(counts)) {
    for (const form of new Set([letter, upperCase(letter, language.casing).normalize('NFC')])) {
      if (form < '\x80' || conversions.size > MOST_CONVERSIONS) continue;
      for (const typed of [...otherSpellings(form), ...(composed.get(form) ?? [])]) conversions.set(typed, form);
    }
  }
  return [...conversions]
    .filter(([from, to]) => !isCovered(from, to, conversions))
    .sort(([a], [b]) => compareWords(a, b));
}

/**
 * True when a shorter entry already does the work: with "ọ" known, "ọ́" needs no entry. Fewer entries are not
 * only smaller. Hunspell's search can miss an entry when others begin with it.
 */
function isCovered(from: string, to: string, conversions: Map<string, string>): boolean {
  for (let end = from.length - 1; end > 0; end--) {
    const shorter = conversions.get(from.slice(0, end));
    if (shorter !== undefined) return shorter + from.slice(end) === to;
  }
  return false;
}

/** All sequences of a letter and its marks that mean the same as `letter` to Unicode, except itself. */
function otherSpellings(letter: string): string[] {
  const [base = '', ...marks] = letter.normalize('NFD');
  if (marks.length === 0) return [];
  const found = new Set<string>();
  const orders = marks.length <= MOST_MARKS ? permutations(marks) : [marks];
  for (const order of orders) {
    for (let taken = 0; taken <= order.length; taken++) {
      const typed = (base + order.slice(0, taken).join('')).normalize('NFC') + order.slice(taken).join('');
      if (typed !== letter && typed.normalize('NFC') === letter) found.add(typed);
    }
  }
  return [...found];
}

function permutations(items: string[]): string[][] {
  if (items.length < 2) return [items];
  return items.flatMap((item, i) => permutations(items.filter((_, j) => j !== i)).map((rest) => [item, ...rest]));
}

let composedCache: Map<string, string[]> | undefined;

/**
 * Letters that have a code point of their own which Unicode advises against, by their advised spelling: Bengali ড়,
 * Devanagari क़, Yiddish אַ. Keyboards still produce them.
 */
function composedLetters(): Map<string, string[]> {
  if (composedCache) return composedCache;
  composedCache = new Map();
  // The two stretches of the Unicode table where such letters live; everything between them is Chinese and Korean.
  for (const [start, end] of [[0x340, 0x2adc], [0xfb1d, 0xfb4e]] as const) {
    for (let code = start; code <= end; code++) {
      const char = String.fromCharCode(code);
      const advised = char.normalize('NFC');
      if (advised === char) continue;
      const known = composedCache.get(advised);
      if (known) known.push(char);
      else composedCache.set(advised, [char]);
    }
  }
  return composedCache;
}

/** What LibreOffice keeps in one piece with the letters on both sides. The full stop is left out: Hunspell deals with it. */
const JOINING_SIGNS = `-·‧${APOSTROPHES}`;
/** And in Hebrew script only. */
const HEBREW_SIGNS = '"׳״';

/** Whether a sign ends the words of this language. */
function endingSigns(language: LanguageSettings): (char: string) => boolean {
  const table = characterTable(language);
  return (char) => ![LETTER, INNER, EDGE, IGNORED].includes(table.at(char, 0));
}

/**
 * For BREAK: signs that end a word in this project although programs hand them over inside of one, as in "d'enfants"
 * where d and enfants are two words. The hyphen is one when words may be put together with it.
 */
export function breakingSigns(language: LanguageSettings, clean: (word: string) => string): string[] {
  const ends = endingSigns(language);
  const signs = JOINING_SIGNS + (scriptOfTag(language.tag) === 'Hebr' ? HEBREW_SIGNS : '');
  return [...signs].filter((char) => (char === '-' && language.splitAtHyphen) || (ends(char) && clean(char) === char));
}

/**
 * For WORDCHARS: what belongs to words besides letters. Only programs that cut up text themselves look at it. Of the
 * characters that are converted to apostrophes it has only ’, because the others mostly serve as quotation marks.
 */
export function wordCharacters(counts: LetterCounts, language: LanguageSettings, conversions: [string, string][]): string {
  const typed = conversions.map(([from, to]) => from.replace(/[`´‘′]/g, '') + to);
  const all = [...counts.keys(), language.wordChars, language.edgeChars, language.ignoreChars, ...typed].join('');
  const ends = endingSigns(language);
  return [...new Set(all.replace(/[\p{L}\s]/gu, ''))].filter((char) => !APOSTROPHES.includes(char) || !ends(char)).sort(compareWords).join('');
}
