import type { Decision, Lexicon, Project, Verdict, WordEntry } from '../types.ts';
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

/**
 * `settlingSpellings` for any word. For one that the texts do not have, or not in this spelling, only the spellings
 * count that let it pass.
 */
export function settlingFor(word: string, lexicon: Lexicon, casing: Casing): string[] {
  const entry = lexicon.entries[lexicon.byKey.get(wordKey(word, casing)) ?? -1];
  return entry?.word === word ? settlingSpellings(entry, casing) : passingSpellings(word, casing);
}

type Said = Pick<Project, 'decisions' | 'language'>;

/**
 * The decision that speaks for a word, if there is one. `settling` are the spellings in which a yes is one to this word.
 *
 * Decisions are kept by spelling, and the spelling of an entry can change when more text arrives ("Paris" becomes "paris"
 * once it is seen like that), so decisions about the same word in other capitals count as well:
 *  - yes, when that spelling covers most of what is in the text;
 *  - no and later always, because accepting "teh" would let the refused "Teh" pass too.
 */
export function decisionAbout(word: string, settling: readonly string[], { decisions, language }: Said): Decision | undefined {
  for (const spelling of settling) {
    const said = decisions.get(spelling);
    if (said?.verdict === 'yes') return said;
  }
  const said = decisionSpellings(word, language.casing).map((spelling) => decisions.get(spelling));
  return said[0] ?? said.find((each) => each?.verdict === 'no') ?? said.find((each) => each?.verdict === 'later');
}

/**
 * The decisions that speak for none of the words in the texts: about words that somebody typed in, and a yes to a name
 * that the texts mostly have in small letters.
 */
export function decisionsApart({ decisions, language: { casing } }: Said, { entries, byKey }: Lexicon): Decision[] {
  return [...decisions.values()].filter(({ word, verdict }) => {
    const entry = entries[byKey.get(wordKey(word, casing)) ?? -1];
    return !entry || (verdict === 'yes' && !settlingSpellings(entry, casing).includes(word));
  });
}

/** How often the texts have a word in just this spelling. */
export function timesWritten(word: string, { key, lower, title, upper, mixed }: WordEntry, casing: Casing): number {
  if (word === key) return lower;
  if (word === titleCase(key, casing)) return title;
  return word === upperCase(key, casing) ? upper : mixed;
}

/**
 * The spellings whose decisions a new one about `word` takes the place of: those that spoke for the word, and a yes that
 * says nothing the new one does not say. A yes to the name "Lagos" is neither when somebody refuses the "lagos" of people
 * who write without capitals.
 */
export function outdatedBy({ word, verdict }: { word: string; verdict: Verdict | 'open' }, settling: readonly string[], { decisions, language }: Said): string[] {
  return decisionSpellings(word, language.casing).filter((spelling) => {
    const said = decisions.get(spelling);
    if (said?.verdict !== 'yes') return said !== undefined;
    return settling.includes(spelling) || (verdict === 'yes' && passingSpellings(spelling, language.casing).includes(word));
  });
}
