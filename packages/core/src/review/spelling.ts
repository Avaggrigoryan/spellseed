import type { WordEntry } from '../types.ts';
import { wordKey } from '../text/lexicon.ts';
import { lowerCase, titleCase, upperCase, type Casing } from '../util.ts';

/**
 * The spellings of an entry that, once in the dictionary, let most of its occurrences pass.
 *
 * Spell checkers accept "Word" and "WORD" for the entry "word", but only "WORD" besides "Word"
 * itself for the entry "Word". So a yes to "Paris" settles an entry seen as "Paris" two hundred
 * times and as "paris" once, but not one that is mostly written "paris".
 */
export function settlingSpellings(entry: WordEntry, casing: Casing): string[] {
  const { word, key, lower, title, upper, mixed } = entry;
  if (casing === 'none') return [word];
  // Zero when a project came without its texts and only the counts are known.
  const half = (lower + title + upper + mixed) / 2;
  const spellings = [word];
  const add = (spelling: string): void => {
    if (!spellings.includes(spelling)) spellings.push(spelling);
  };
  if (mixed <= half) add(key);
  if (title + upper > half) add(titleCase(key, casing));
  if (upper > half) add(upperCase(key, casing));
  return spellings;
}

/** How most occurrences of an entry are written, or the entry's own spelling when there is no such majority. */
export function usualSpelling({ word, key, lower, title, upper, mixed }: WordEntry, casing: Casing): string {
  if (casing === 'none') return word;
  const half = (lower + title + upper + mixed) / 2;
  if (lower > half) return key;
  if (title > half) return titleCase(key, casing);
  return upper > half ? upperCase(key, casing) : word;
}

/** The dictionary spellings that let `word` pass, itself first: "EV" passes with "EV", "ev" or "Ev", but "ev" only with "ev". */
export function passingSpellings(word: string, casing: Casing): string[] {
  if (casing === 'none') return [word];
  const spellings = [word];
  const lower = lowerCase(word, casing);
  const title = titleCase(lower, casing);
  const capitals = word === upperCase(lower, casing);
  if (word !== lower && (word === title || capitals)) spellings.push(lower);
  if (word !== title && capitals) spellings.push(title);
  return spellings;
}

/** Every way to write `word` that a decision about it may be stored under, itself first: "isiZulu" also as "IsiZulu". */
export function decisionSpellings(word: string, casing: Casing): string[] {
  if (casing === 'none') return [word];
  const key = wordKey(word, casing);
  return [...new Set([word, key, titleCase(key, casing), upperCase(key, casing), titleCase(word, casing)])];
}
