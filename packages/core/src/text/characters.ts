import type { LanguageSettings } from '../types.ts';
import { isWrittenWithoutSpaces } from './language.ts';

/** What a character can mean to the tokenizer. */
export const SPACE = 1;
export const LINE_END = 2;
export const LETTER = 3;
export const MARK = 4;
/** Not part of the spelling: dropped from the word, but does not end it. */
export const IGNORED = 5;
/** ZWNJ, ZWJ and the Mongolian vowel separator: part of a word only between its letters. */
export const JOINER = 6;
/** From `wordChars`: part of a word only between two letters. */
export const INNER = 7;
/** From `edgeChars`: part of a word next to one letter. */
export const EDGE = 8;
export const DIGIT = 9;
export const SENTENCE_END = 10;
/** Comma, colon and the like. */
export const PAUSE = 11;
export const QUOTE = 12;
export const OTHER = 13;

/** Everything people type when they mean an apostrophe. The capital saltillo is there for its small form. */
export const APOSTROPHES = "'’‘ʼʻ`´′ꞌꞋ";

/** Characters that have no width and no meaning for spelling. */
export const INVISIBLE = '\u00ad\u2060\ufeff';
/** Also invisible, but in Thai or Khmer text it is the only sign of where a word ends. */
export const ZERO_WIDTH_SPACE = '\u200b';

export const ZWJ = 0x200d;

function generalClass(codePoint: number): number {
  const char = String.fromCodePoint(codePoint);
  if (/[\n\v\f\r\u0085\u2028\u2029]/.test(char)) return LINE_END;
  if (/[\u180e\u200c\u200d]/.test(char)) return JOINER;
  if (/\p{L}/u.test(char)) return LETTER;
  if (/\p{M}/u.test(char)) return MARK;
  if (/\p{Nd}/u.test(char)) return DIGIT;
  if (/\s/.test(char)) return SPACE;
  if (/[\p{Sentence_Terminal}…]/u.test(char)) return SENTENCE_END;
  if (/[,;:،؛፣፤፥、՝]/.test(char)) return PAUSE;
  if (/[\p{Quotation_Mark}`´]/u.test(char)) return QUOTE;
  return OTHER;
}

/**
 * Looks up what a character means in one language. Each character is worked out once, so scanning
 * megabytes of text costs an array read per character.
 */
export class CharacterTable {
  /** 0 means "not worked out yet". Untouched pages of this array never reach real memory. */
  readonly #classes = new Uint8Array(0x110000);

  constructor(language: LanguageSettings) {
    const { apostrophe } = language;
    // Later lines win: what the user lists is stronger than what a character is in general.
    if (apostrophe !== null) {
      const all = [...APOSTROPHES, ...apostrophe];
      const strongest = Math.max(
        ...all.map((char) =>
          language.edgeChars.includes(char) ? EDGE : language.wordChars.includes(char) ? INNER : 0,
        ),
        [...apostrophe].some((char) => /\p{L}/u.test(char)) ? INNER : 0,
      );
      if (strongest > 0) for (const char of all) this.#allow(char, strongest);
    }
    for (const char of language.wordChars) {
      if (this.of(char.codePointAt(0)!) !== EDGE) this.#allow(char, INNER);
    }
    for (const char of language.edgeChars) this.#allow(char, EDGE);
    for (const char of language.ignoreChars) this.#set(char, IGNORED);
    for (const char of INVISIBLE) this.#set(char, IGNORED);
    this.#set(ZERO_WIDTH_SPACE, isWrittenWithoutSpaces(language.tag) ? SPACE : IGNORED);
  }

  #set(char: string, value: number): void {
    this.#classes[char.codePointAt(0)!] = value;
  }

  /** Letters, marks and white space keep their meaning, whatever list they are on. */
  #allow(char: string, value: number): void {
    const general = generalClass(char.codePointAt(0)!);
    if (general !== LETTER && general !== MARK && general !== SPACE && general !== LINE_END) this.#set(char, value);
  }

  of(codePoint: number): number {
    return this.#classes[codePoint] || (this.#classes[codePoint] = generalClass(codePoint));
  }

  /** The class of the character that starts at `index`, or 0 at the end of the text. */
  at(text: string, index: number): number {
    const codePoint = text.codePointAt(index);
    return codePoint === undefined ? 0 : this.of(codePoint);
  }
}

const recent = new Map<string, CharacterTable>();

/** Tables are shared between calls, because checking a text box asks for the same one again and again. */
export function characterTable(language: LanguageSettings): CharacterTable {
  const { tag, wordChars, edgeChars, ignoreChars, apostrophe } = language;
  const key = JSON.stringify([tag, wordChars, edgeChars, ignoreChars, apostrophe]);
  let table = recent.get(key);
  if (table === undefined) {
    table = new CharacterTable(language);
    if (recent.size >= 8) recent.delete(recent.keys().next().value!);
    recent.set(key, table);
  }
  return table;
}
