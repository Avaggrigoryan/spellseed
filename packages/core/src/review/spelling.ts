import type { Decision, Lexicon, Project, Verdict, WordEntry } from '../types.ts';
import { shapeOf, smallLetters, wordKey } from '../text/lexicon.ts';
import { PALOCHKA, SMALL_PALOCHKA } from '../text/scripts.ts';
import { capitalized, changeFirst, compareWords, titleCase, upperCase, type Casing } from '../util.ts';

/**
 * The spellings of an entry that, once in the dictionary, let most of its occurrences pass.
 *
 * Spell checkers accept "Word" and "WORD" for the entry "word", but only "WORD" besides "Word"
 * itself for the entry "Word". So a yes to "Paris" settles an entry seen as "Paris" two hundred
 * times and as "paris" once, but not one that is mostly written "paris".
 */
export function settlingSpellings(entry: WordEntry, casing: Casing): string[] {
  const { word, lower, title, upper, mixed } = entry;
  if (casing === 'none') return [word];
  const spellings = new Set(passingSpellings(word, casing));
  // Zero when a project came without its texts and only the counts are known.
  const half = (lower + title + upper + mixed) / 2;
  const small = smallLetters(word, casing);
  if (mixed <= half) spellings.add(small);
  if (title + upper > half) for (const spelling of atStart(small, casing)) spellings.add(spelling);
  if (upper > half) spellings.add(upperCase(small, casing));
  return [...spellings];
}

/** How a word in small letters begins a sentence. After an apostrophe that has a capital itself people write it in two ways. */
const atStart = (small: string, casing: Casing): string[] => [titleCase(small, casing), capitalized(small, casing)];

/** How most occurrences of an entry are written, or the entry's own spelling when there is no such majority. */
export function usualSpelling({ word, lower, title, upper, mixed }: WordEntry, casing: Casing): string {
  if (casing === 'none') return word;
  const half = (lower + title + upper + mixed) / 2;
  if (lower > half) return smallLetters(word, casing);
  if (title > half) return shapeOf(word, casing) === 'title' ? word : capitalized(smallLetters(word, casing), casing);
  return upper > half ? upperCase(smallLetters(word, casing), casing) : word;
}

/**
 * The dictionary spellings that let `word` pass, itself first: "EV" passes with "EV", "ev" or "Ev", but "ev" only with
 * "ev". "IsiZulu" passes with "isiZulu", which begins a sentence like that.
 */
export function passingSpellings(word: string, casing: Casing): string[] {
  if (casing === 'none') return [word];
  const small = smallLetters(word, casing);
  if (word === small) return [word];
  const titles = atStart(small, casing);
  if (titles.includes(word)) return [word, small];
  if (shapeOf(word, casing) === 'upper') return [...new Set([word, small, ...titles])];
  return [...new Set([word, changeFirst(word, (letter) => smallLetters(letter, casing))])];
}

/** Whether a word passes as soon as `other` is in the dictionary. A word in capitals does with any spelling of it. */
export function passesWith(word: string, other: string, casing: Casing): boolean {
  // Whoever typed the small palochka gets the large one in the dictionary.
  const passing = passingSpellings(word, casing);
  if (passing.includes(other) || passing.includes(other.replaceAll(SMALL_PALOCHKA, PALOCHKA))) return true;
  return shapeOf(word, casing) === 'upper' && wordKey(other, casing) === wordKey(word, casing);
}

/**
 * `settlingSpellings` for any word. For one that the texts do not have, or not in this spelling, only the spellings
 * count that let it pass.
 */
export function settlingFor(word: string, lexicon: Lexicon, casing: Casing): string[] {
  const entry = lexicon.entries[lexicon.byKey.get(wordKey(word, casing)) ?? -1];
  return entry?.word === word ? settlingSpellings(entry, casing) : passingSpellings(word, casing);
}

interface Said {
  decisions: Project['decisions'];
  language: { casing: Casing };
}

/** The spellings with capitals that somebody decided about, by `wordKey`. */
type Capitals = Map<string, string[]>;

const remembered = new WeakMap<Said['decisions'], { casing: Casing; capitals: Capitals }>();

function capitalsOf({ decisions, language: { casing } }: Said): Capitals {
  const last = remembered.get(decisions);
  if (last?.casing === casing) return last.capitals;
  const capitals: Capitals = new Map();
  for (const word of decisions.keys()) addTo(capitals, word, casing);
  remembered.set(decisions, { casing, capitals });
  return capitals;
}

/** The order does not depend on who was first: "Rose" comes before "ROSE". */
function addTo(capitals: Capitals, word: string, casing: Casing): void {
  const key = wordKey(word, casing);
  if (word === key) return;
  const others = capitals.get(key) ?? [];
  if (!others.includes(word)) capitals.set(key, [...others, word].sort((a, b) => compareWords(b, a)));
}

/** Puts a decision into a project that is changed in place. After `Map.set` alone the functions here would not find it. */
export function putDecision({ decisions }: Said, decision: Decision): void {
  decisions.set(decision.word, decision);
  const last = remembered.get(decisions);
  if (last) addTo(last.capitals, decision.word, last.casing);
}

/** What was decided about a word in any capitals. The decision about its own spelling comes first. */
export function decisionsOn(word: string, said: Said): Decision[] {
  const { decisions, language: { casing } } = said;
  const key = wordKey(word, casing);
  const spellings = [word, ...(word === key ? [] : [key]), ...(capitalsOf(said).get(key) ?? []).filter((other) => other !== word)];
  return spellings.map((spelling) => decisions.get(spelling)).filter((decision) => decision !== undefined);
}

/** The yes that lets a word pass just as it is written, if there is one. */
export function acceptedAs(word: string, said: Said): Decision | undefined {
  return decisionsOn(word, said).find((each) => each.verdict === 'yes' && passesWith(word, each.word, said.language.casing));
}

/**
 * The decision that speaks for a word, if there is one. `settling` are the spellings in which a yes is one to this word.
 *
 * Decisions are kept by spelling, and the spelling of an entry can change when more text arrives ("Paris" becomes "paris"
 * once it is seen like that), so decisions about the same word in other capitals count as well:
 *  - yes, when that spelling covers most of what is in the text;
 *  - no and later always, because accepting "teh" would let the refused "Teh" pass too.
 */
export function decisionAbout(word: string, settling: readonly string[], said: Said): Decision | undefined {
  const about = decisionsOn(word, said);
  return about.find((each) => each.verdict === 'yes' && speaksFor(word, settling, each.word, said.language.casing))
    ?? about.find((each) => each.word === word)
    ?? about.find((each) => each.verdict === 'no')
    ?? about.find((each) => each.verdict === 'later');
}

/** Whether somebody refused a word as it is written. */
export const isRefused = (word: string, said: Said): boolean =>
  decisionAbout(word, passingSpellings(word, said.language.casing), said)?.verdict === 'no';

/** `isRefused` for asking about very many words, nearly all of which nobody has refused in any capitals. */
export function refusedBy(said: Said): (word: string) => boolean {
  const { casing } = said.language;
  const keys = new Set<string>();
  for (const { word, verdict } of said.decisions.values()) if (verdict === 'no') keys.add(wordKey(word, casing));
  return (word) => keys.size > 0 && keys.has(wordKey(word, casing)) && isRefused(word, said);
}

/** The spellings whose decisions go when somebody says that these words are right after all. */
export function refusalsOf(words: readonly string[], said: Said): string[] {
  const { casing } = said.language;
  const refused = words.filter((word) => isRefused(word, said));
  return [...new Set(refused.flatMap((word) => outdatedBy({ word, verdict: 'open' }, passingSpellings(word, casing), said)))];
}

/** `decisionAbout` for a word of the texts. */
export function decisionOf(entry: WordEntry, said: Said): Decision | undefined {
  // Most words have no answer or a plain yes, and it takes longer to work out which other ones would count.
  const own = said.decisions.get(entry.word);
  if (own?.verdict === 'yes') return own;
  if (decisionsOn(entry.word, said).length === 0) return undefined;
  return decisionAbout(entry.word, settlingSpellings(entry, said.language.casing), said);
}

/**
 * Whether a yes to the spelling `yes` is one to a word as well. Where the texts mostly have "MCDONALD", every spelling is:
 * all of them let that pass.
 */
export const speaksFor = (word: string, settling: readonly string[], yes: string, casing: Casing): boolean =>
  settling.includes(yes) || [word, ...settling].some((spelling) => passesWith(spelling, yes, casing));

/**
 * The decisions that speak for none of the words in the texts: about words that somebody typed in, and a yes to a name
 * that the texts mostly have in small letters.
 */
export function decisionsApart(said: Said, { entries, byKey }: Lexicon): Decision[] {
  const { decisions, language: { casing } } = said;
  return [...decisions.values()].filter((each) => {
    const { word, verdict } = each;
    const entry = entries[byKey.get(wordKey(word, casing)) ?? -1];
    return !entry || (verdict === 'yes' && !speaksFor(entry.word, settlingSpellings(entry, casing), word, casing));
  });
}

/**
 * How often the texts have a word in just this spelling. An entry does not say which capitals inside it was seen with, so
 * they are taken to be always the same: those of the entry, if it has some.
 */
export function timesWritten(word: string, entry: WordEntry, casing: Casing): number {
  const shape = shapeOf(word, casing);
  return shape === 'mixed' && word !== entry.word && shapeOf(entry.word, casing) === 'mixed' ? 0 : entry[shape];
}

/** How many times the texts have a word in a way that passes with one of these spellings in the dictionary. */
export function timesPassing(spellings: readonly string[], entry: WordEntry, casing: Casing): number {
  if (spellings.length === 0) return 0;
  const { word, lower, title, upper, mixed } = entry;
  const shapes = new Set(spellings.map((spelling) => shapeOf(spelling, casing)));
  const isSmall = shapes.has('lower');
  const isInside = shapes.has('mixed') && (shapeOf(word, casing) !== 'mixed' || spellings.some((spelling) => passesWith(word, spelling, casing)));
  return (isSmall ? lower : 0) + (isSmall || shapes.has('title') ? title : 0) + (isInside ? mixed : 0) + upper;
}

/**
 * The spellings whose decisions a new one about `word` takes the place of: those that spoke for the word, and a yes that
 * says nothing the new one does not say. A yes to the name "Lagos" is neither when somebody refuses the "lagos" of people
 * who write without capitals.
 */
export function outdatedBy({ word, verdict }: { word: string; verdict: Verdict | 'open' }, settling: readonly string[], said: Said): string[] {
  const { casing } = said.language;
  return decisionsOn(word, said)
    .filter((old) => old.verdict !== 'yes' || speaksFor(word, settling, old.word, casing) || (verdict === 'yes' && passesWith(old.word, word, casing)))
    .map((old) => old.word);
}
