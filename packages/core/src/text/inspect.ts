import type { CharacterInfo, LanguageSettings, Lexicon, WordEntry } from '../types.ts';
import { compareWords } from '../util.ts';
import { findAddresses } from './addresses.ts';
import { APOSTROPHES, DIGIT, EDGE, LETTER, MARK, OTHER, PAUSE, characterTable } from './characters.ts';
import { previousCharacter } from './scan.ts';
import { NO_SCRIPT, PALOCHKA, leadingScript, lookAlike, scriptCounts, scriptOf, usesPalochka } from './scripts.ts';

const EXAMPLES = 5;

/**
 * Accents that can stand on any letter belong to that letter: ẹ́ is one character to its readers.
 * Signs that belong to a script, such as Devanagari vowels, are listed on their own.
 */
const CHARACTER = /[^][\u0300-\u036f\u0483-\u0487\u1ab0-\u1aff\u1dc0-\u1dff\u20d0-\u20ff\ufe20-\ufe2f]*/gu;

/** Cuts a word into the characters that `inspectCharacters` lists. */
export function lettersOf(word: string): string[] {
  return word.match(CHARACTER) ?? [];
}

/** Printers' ligatures and joined Arabic shapes: left over from PDF files, never typed. */
const PRINTED_FORM = /[\ufb00-\ufb06\ufb13-\ufb17\ufb50-\ufdff\ufe70-\ufefc\uff21-\uff3a\uff41-\uff5a]/u;

/** Between two letters these usually mean that a space is missing. */
const ORDINARY_PUNCTUATION = /[,;،؛、/\\_&|\p{Pd}\p{Ps}\p{Pe}\p{Pi}\p{Pf}"]/u;

interface Tally {
  char: string;
  count: number;
  words: number;
  examples: string[];
  /** Distinct words in which it stands next to letters of another script. */
  mixedWords: number;
}

/** Counts something found in running text, by the stretch of text between spaces around it. */
class Surroundings {
  count = 0;
  readonly words = new Map<string, number>();

  add(text: string, index: number): void {
    this.count++;
    let start = index;
    let end = index + 1;
    while (start > 0 && index - start < 40 && !/\s/.test(text[start - 1]!)) start--;
    while (end < text.length && end - index < 40 && !/\s/.test(text[end]!)) end++;
    const word = text.slice(start, end).replace(/^[^\p{L}\p{M}\p{N}]+|[^\p{L}\p{M}\p{N}]+$/gu, '');
    this.words.set(word, (this.words.get(word) ?? 0) + 1);
  }

  examples(): string[] {
    return [...this.words]
      .sort(([a, x], [b, y]) => y - x || compareWords(a, b))
      .slice(0, EXAMPLES)
      .map(([word]) => word);
  }
}

/** Every character the words are made of. */
function countInWords(entries: readonly WordEntry[]): Map<string, Tally> {
  const tallies = new Map<string, Tally>();
  const byFrequency = [...entries].sort((a, b) => b.count - a.count || compareWords(a.key, b.key));
  for (const entry of byFrequency) {
    const isMixed = scriptCounts(entry.key).size > 1;
    const seen = new Set<string>();
    for (const char of lettersOf(entry.key)) {
      let tally = tallies.get(char);
      if (tally === undefined) tallies.set(char, (tally = { char, count: 0, words: 0, examples: [], mixedWords: 0 }));
      tally.count += entry.count;
      if (seen.has(char)) continue;
      seen.add(char);
      tally.words++;
      if (isMixed) tally.mixedWords++;
      if (tally.examples.length < EXAMPLES) tally.examples.push(entry.word);
    }
  }
  return tallies;
}

/**
 * What the words no longer show: apostrophes before they were unified, and digits or symbols that
 * stand between letters without being word characters.
 */
function countBetweenLetters(lexicon: Lexicon, language: LanguageSettings): Map<string, Surroundings> {
  const table = characterTable(language);
  const found = new Map<string, Surroundings>();
  for (const { text } of lexicon.sources) {
    const addresses = findAddresses(text);
    let nextAddress = 0;
    let previous = 0;
    for (let i = 0; i < text.length; ) {
      if (i === addresses[nextAddress]) {
        i = addresses[nextAddress + 1]!;
        nextAddress += 2;
        previous = 0;
        continue;
      }
      const codePoint = text.codePointAt(i)!;
      const kind = table.of(codePoint);
      const after = i + (codePoint > 0xffff ? 2 : 1);
      const char = kind === LETTER && codePoint < 0x2b0 ? '' : String.fromCodePoint(codePoint);
      const isApostrophe = char !== '' && APOSTROPHES.includes(char);
      if (isApostrophe || kind === DIGIT || kind === OTHER || kind === PAUSE) {
        const letterBefore = previous === LETTER || previous === MARK;
        const letterAfter = table.at(text, after) === LETTER;
        const counts = isApostrophe
          ? kind === LETTER || kind === EDGE
            ? letterBefore || letterAfter
            : letterBefore && letterAfter
          : letterBefore && letterAfter && !ORDINARY_PUNCTUATION.test(char);
        if (counts) {
          if (!found.has(char)) found.set(char, new Surroundings());
          found.get(char)!.add(text, i);
        }
      }
      previous = kind;
      i = after;
    }
  }
  return found;
}

/** With fewer different words almost every letter is in only a few, so none is called rare. */
export const WORDS_TO_CALL_RARE = 200;

/** All characters found in the words, and those that may belong there, most frequent first. */
export function inspectCharacters(lexicon: Lexicon, language: LanguageSettings): CharacterInfo[] {
  const tallies = countInWords(lexicon.entries);
  const between = countBetweenLetters(lexicon, language);
  const palochka = usesPalochka(language.tag);
  const confirmed = new Set(language.knownLetters);

  const letters = new Map<string, number>();
  for (const { char, count } of tallies.values()) {
    for (const script of scriptCounts(char).keys()) letters.set(script, (letters.get(script) ?? 0) + count);
  }
  const mainScript = leadingScript(letters);
  const rareLimit = lexicon.entries.length < WORDS_TO_CALL_RARE ? 0 : Math.max(1, Math.floor(lexicon.entries.length / 2000));

  /** The apostrophe the others should become: the chosen one, or else the most frequent. */
  const variants = [...between].filter(([char]) => APOSTROPHES.includes(char));
  const usual =
    language.apostrophe ?? variants.sort(([a, x], [b, y]) => y.count - x.count || compareWords(a, b))[0]?.[0];

  const result: CharacterInfo[] = [];
  for (const { char, count, words, examples, mixedWords } of tallies.values()) {
    // With texts at hand, apostrophes are listed below as they were typed.
    if (APOSTROPHES.includes(char) && variants.length > 0) continue;
    const base = String.fromCodePoint(char.codePointAt(0)!);
    const script = scriptOf(base);
    const info: CharacterInfo = { char, count, script, words, examples };
    const [ownScript] = scriptCounts(base).keys();
    if (confirmed.has(char)) {
      // Somebody who knows the language has answered already.
    } else if (PRINTED_FORM.test(char)) {
      info.issue = 'look-alike';
      info.meant = char.normalize('NFKC');
    } else if (ownScript !== undefined && mainScript !== undefined && ownScript !== mainScript) {
      // A Latin "o" in "Google" is only another script; one in the middle of a Cyrillic word is a slip.
      const [letter, ...accents] = char.normalize('NFD');
      const twin = mixedWords * 2 >= words ? lookAlike(letter!, mainScript, palochka) : undefined;
      info.issue = twin === undefined ? 'other-script' : 'look-alike';
      if (twin !== undefined) info.meant = (twin + accents.join('')).normalize('NFC');
    } else if (palochka && lookAlike(char, 'Cyrl', true) === PALOCHKA) {
      info.issue = 'look-alike';
      info.meant = PALOCHKA;
    } else if (script !== NO_SCRIPT && words <= rareLimit) {
      info.issue = 'rare';
    }
    result.push(info);
  }

  for (const [char, places] of between) {
    const info: CharacterInfo = {
      char, count: places.count, script: NO_SCRIPT, words: places.words.size, examples: places.examples(),
    };
    if (APOSTROPHES.includes(char)) {
      if (char !== usual && !language.wordChars.includes(char)) {
        info.issue = 'apostrophe-variant';
        info.meant = usual!;
      }
    } else if (/\p{Nd}/u.test(char)) {
      info.issue = 'digit';
      if (palochka && char === '1') info.meant = PALOCHKA;
    } else {
      info.issue = 'symbol';
    }
    result.push(info);
  }
  return result.sort((a, b) => b.count - a.count || compareWords(a.char, b.char));
}
