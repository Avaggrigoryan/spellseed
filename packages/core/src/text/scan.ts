import { findAddresses } from './addresses.ts';
import {
  APOSTROPHES, DIGIT, EDGE, IGNORED, INNER, JOINER, LETTER, LINE_END, MARK, PAUSE, QUOTE, SENTENCE_END,
  SPACE, ZWJ, type CharacterTable,
} from './characters.ts';

/** Hunspell refuses words of 100 characters or more, so longer runs are of no use to anyone. */
export const LONGEST_WORD = 99;

const APOSTROPHE_CODES = new Set([...APOSTROPHES].map((char) => char.charCodeAt(0)));

/** Offset of the character before `index`, which must be greater than 0. */
export function previousCharacter(text: string, index: number): number {
  const isPairEnd = (text.charCodeAt(index - 1) & 0xfc00) === 0xdc00;
  return isPairEnd && index > 1 && (text.charCodeAt(index - 2) & 0xfc00) === 0xd800 ? index - 2 : index - 1;
}

function width(codePoint: number): number {
  return codePoint > 0xffff ? 2 : 1;
}

/** Where the word ends whose first letter lies just before `index`. */
export function wordEnd(text: string, table: CharacterTable, index: number, limit: number): number {
  let i = index;
  let previous = LETTER;
  while (i < limit) {
    const codePoint = text.codePointAt(i)!;
    const kind = table.of(codePoint);
    const next = i + width(codePoint);
    if (kind === LETTER || kind === MARK || kind === IGNORED) {
      previous = kind;
      i = next;
    } else if (kind === INNER || kind === EDGE) {
      const letterFollows = next < limit && table.at(text, next) === LETTER;
      if (!letterFollows) return kind === EDGE ? next : i;
      previous = kind;
      i = next;
    } else if (kind === JOINER) {
      let after = next;
      while (after < limit && table.at(text, after) === JOINER) after++;
      const follows = after < limit ? table.at(text, after) : 0;
      // Older Malayalam text ends words with virama + ZWJ, where it is part of the letter.
      if (follows !== LETTER && follows !== MARK) return codePoint === ZWJ && previous === MARK ? next : i;
      i = after;
    } else {
      return i;
    }
  }
  return i;
}

const DECIMAL = /^\p{Nd}/u;

/** Digits stick to a word even when the language lists them as word characters: 1977 next to a. */
function isDigitAt(text: string, table: CharacterTable, index: number): boolean {
  const codePoint = text.codePointAt(index)!;
  const kind = table.of(codePoint);
  return kind === DIGIT || ((kind === INNER || kind === EDGE) && DECIMAL.test(String.fromCodePoint(codePoint)));
}

/** False for a run of nothing but apostrophes, some of which count as letters in Unicode. */
function hasRealLetter(text: string, table: CharacterTable, start: number, end: number): boolean {
  for (let i = start; i < end; ) {
    const codePoint = text.codePointAt(i)!;
    if (table.of(codePoint) === LETTER && !APOSTROPHE_CODES.has(codePoint)) return true;
    i += width(codePoint);
  }
  return false;
}

/**
 * Calls `visit` for every word of the text, in order. This is the inner loop of everything that
 * reads running text, so it builds no strings and no objects.
 */
export function scanWords(
  text: string,
  table: CharacterTable,
  visit: (start: number, end: number, sentenceStart: boolean) => void,
): void {
  const addresses = findAddresses(text);
  /** A capital at this point would say nothing about the word. */
  let fresh = true;
  /** 1 right after a comma or colon, 2 when a space followed: an opening quote now starts direct speech. */
  let pause = 0;
  let i = 0;

  for (let next = 0; next <= addresses.length; next += 2) {
    const limit = addresses[next] ?? text.length;
    while (i < limit) {
      const codePoint = text.codePointAt(i)!;
      const kind = table.of(codePoint);
      const after = i + width(codePoint);

      if (kind === LETTER || (kind === EDGE && after < limit && table.at(text, after) === LETTER)) {
        const end = wordEnd(text, table, after, limit);
        const touchesDigit =
          (i > 0 && isDigitAt(text, table, previousCharacter(text, i))) ||
          (end < text.length && isDigitAt(text, table, end));
        if (!touchesDigit && end - i <= LONGEST_WORD && hasRealLetter(text, table, i, end)) visit(i, end, fresh);
        fresh = false;
        pause = 0;
        i = end;
        continue;
      }

      switch (kind) {
        case LINE_END:
        case SENTENCE_END:
          fresh = true;
          pause = 0;
          break;
        case PAUSE:
          fresh = false;
          pause = 1;
          break;
        case SPACE:
          if (pause === 1) pause = 2;
          break;
        case QUOTE:
        case INNER:
        case EDGE:
          // INNER and EDGE because the language may use the quote character as an apostrophe.
          if (pause === 2 && (kind === QUOTE || APOSTROPHE_CODES.has(codePoint))) fresh = true;
          pause = 0;
          break;
        default:
          // Brackets, dashes, bullets and verse numbers change nothing.
          pause = 0;
      }
      i = after;
    }
    if (next < addresses.length) {
      fresh = false;
      pause = 0;
      i = addresses[next + 1]!;
    }
  }
}
