import {
  APOSTROPHES, composeText, inspectCharacters, leadingScript, lettersOf, scriptCounts, tokenize, type CharacterInfo, type Lexicon, type Project,
  type WordState, WORDS_TO_CALL_RARE,
} from '@spellseed/core';
import { hyphenEffect, type HyphenEffect } from './effect.ts';
import { APOSTROPHE_SIGNS } from './signs.ts';
import type { View } from './view.ts';

/** Letters of a script that is not the language's own, taken together: one question instead of twenty. */
export interface ForeignScript {
  script: string;
  letters: string[];
  words: number;
  count: number;
  examples: string[];
  /** Those of the words that nobody has decided about, the most frequent first. */
  open: string[];
}

/** A character that needs an answer. */
export interface OddLetter extends CharacterInfo {
  /** Nothing for a digit: it ends a word, so there is no word with it to decide about. */
  open: string[];
}

/** Something found in the texts, with words that show it. */
export interface Found {
  char: string;
  count: number;
  examples: string[];
}

export interface FoundMark extends Found {
  /** Letters that contain this mark but are stored as one character. The mark cannot be left out of those. */
  partOf: string[];
}

export interface LetterFacts {
  /** ISO 15924 code of the script most letters belong to. */
  mainScript: string | undefined;
  /** How many different words it takes before rare letters are looked for, or null when there are enough. */
  rareFrom: number | null;
  /** Characters that need an answer, the most frequent first. */
  odd: OddLetter[];
  foreign: ForeignScript[];
  /** The letters of the words, in alphabetical order, those of other scripts at the end. */
  alphabet: CharacterInfo[];
  /** How many rarer ones were left out of `alphabet`. */
  moreLetters: number;
  /** Whether the order is the one of this language, or only a general one. */
  ownOrder: boolean;
  /** Characters without a shape of their own that are part of words. */
  invisible: CharacterInfo[];
  /** What besides letters may stand inside a word or was found there. */
  inner: (Found & { edge: Found })[];
  /** Apostrophes between letters, as they were typed. */
  apostrophes: Found[];
  /** Words with an apostrophe before the first or after the last letter. Some of those are quotation marks. */
  apostropheEdges: string[];
  /** Signs over, under and between letters that some languages write only as a help for reading. */
  marks: FoundMark[];
  /** Different words typed with look-alike letters of another script, as typed and as they are read once repaired. */
  mixed: { words: number; examples: { typed: string; read: string }[] };
  /** A word seen with and without a capital. null when there are no capitals in the texts. */
  capitals: { example: string | undefined } | null;
  hyphen: HyphenEffect;
}

const MOST_ODD = 200;
const MOST_LETTERS = 400;
const EXAMPLES = 3;

/** Accents, vowel points and reading marks that can stand on many letters. Vowel signs of Indian scripts are not among them. */
const MARKS = /[\u0300-\u036f\u0483-\u0487\u0591-\u05bd\u05bf\u05c1\u05c2\u05c4\u05c5\u05c7\u0610-\u061a\u064b-\u065f\u0670\u06d6-\u06dc\u06df-\u06e4\u06e7\u06e8\u06ea-\u06ed\u08d3-\u08e1\u08e3-\u08ff]/u;

/** With the ids of all its words instead of those that are open. */
type Lasting<T> = Omit<T, 'open'> & { ids: number[] };

type LastingFacts = Omit<LetterFacts, 'odd' | 'foreign' | 'hyphen'> & { odd: Lasting<OddLetter>[]; foreign: Lasting<ForeignScript>[] };

let last: { lexicon: Lexicon; language: Project['language']; facts: LastingFacts } | undefined;

export function letterFacts(project: Project, view: View): LetterFacts {
  const { lexicon, states } = view;
  const { language } = project;
  // Answers about words change only what is still open. The rest takes seconds in a large project.
  if (last?.lexicon !== lexicon || last.language !== language) last = { lexicon, language, facts: lastingFacts(project, lexicon) };
  const { odd, foreign, ...rest } = last.facts;
  const withOpen = <T extends { ids: number[] }>({ ids, ...info }: T) => ({
    ...info,
    open: ids.filter((id) => isOpen(states[id]!)).map((id) => lexicon.entries[id]!.word),
  });
  return {
    ...rest,
    odd: odd.map(withOpen).filter(({ issue, open }) => issue === 'digit' || open.length > 0),
    foreign: foreign.map(withOpen).filter(({ open }) => open.length > 0),
    hyphen: hyphenEffect(project, view),
  };
}

const isOpen = (state: WordState) => state !== 'yes' && state !== 'no';

function lastingFacts(project: Project, lexicon: Lexicon): LastingFacts {
  const { language } = project;
  const characters = inspectCharacters(lexicon, language);
  const isLetter = ({ char }: CharacterInfo) => /^[\p{L}\p{M}]/u.test(char) && !APOSTROPHES.includes(char);
  const letters = characters.filter(isLetter);
  const isForeign = ({ issue }: CharacterInfo) => issue === 'other-script';
  const main = mainScript(letters);
  // By the script alone, so that a letter stays where it is when somebody says that it belongs to the language.
  const isElsewhere = ({ script }: CharacterInfo) => script !== main && script !== 'Zyyy';
  const collator = new Intl.Collator(language.tag);
  const byAlphabet = (a: CharacterInfo, b: CharacterInfo) =>
    Number(isElsewhere(a)) - Number(isElsewhere(b)) || collator.compare(a.char, b.char) || (a.char < b.char ? -1 : 1);

  // Digits and signs between letters are a matter of the settings, unless they stand for a letter.
  const isOdd = (info: CharacterInfo) => info.issue === 'rare' || info.issue === 'look-alike' || (info.issue === 'digit' && info.meant !== undefined);
  const odd = characters.filter(isOdd).slice(0, MOST_ODD);
  const idsWith = wordsWith(lexicon, odd.map(({ char }) => char));
  const surroundings = new Surroundings(lexicon);
  return {
    mainScript: main,
    rareFrom: lexicon.entries.length < WORDS_TO_CALL_RARE ? WORDS_TO_CALL_RARE : null,
    odd: odd.map((info) => ({ ...info, ids: idsWith.get(info.char)! })),
    foreign: foreignScripts(lexicon, letters.filter(isForeign)),
    alphabet: letters.slice(0, MOST_LETTERS).sort(byAlphabet),
    moreLetters: Math.max(0, letters.length - MOST_LETTERS),
    ownOrder: Intl.Collator.supportedLocalesOf(language.tag).length > 0,
    invisible: characters.filter(({ char }) => /^[\u180e\u200c\u200d]/.test(char)),
    inner: innerCharacters(project, characters, surroundings),
    apostrophes: characters
      .filter(({ char }) => APOSTROPHE_SIGNS.includes(char))
      .map(({ char, count, examples }) => ({ char, count, examples: examples.slice(0, EXAMPLES) })),
    apostropheEdges: [...surroundings.find(atEdge(classOf(APOSTROPHES))).values()].flatMap(({ examples }) => examples).slice(0, EXAMPLES),
    marks: marksOf(project, letters, surroundings),
    mixed: mixedWords(project, lexicon),
    capitals: capitalsOf(lexicon),
  };
}

/** The ids of the words with each of these letters. */
function wordsWith(lexicon: Lexicon, letters: readonly string[]): Map<string, number[]> {
  const found = new Map<string, number[]>(letters.map((letter) => [letter, []]));
  if (letters.length > 0) {
    for (const { id, key } of entriesWith(lexicon, letters)) {
      for (const letter of new Set(lettersOf(key))) found.get(letter)?.push(id);
    }
  }
  return found;
}

function mainScript(letters: readonly CharacterInfo[]): string | undefined {
  const counts = new Map<string, number>();
  for (const { char, count } of letters) {
    for (const script of scriptCounts(char).keys()) counts.set(script, (counts.get(script) ?? 0) + count);
  }
  return leadingScript(counts);
}

function foreignScripts(lexicon: Lexicon, foreign: readonly CharacterInfo[]): Lasting<ForeignScript>[] {
  const byScript = new Map<string, string[]>();
  for (const { char, script } of foreign) {
    if (!byScript.has(script)) byScript.set(script, []);
    byScript.get(script)!.push(char);
  }
  return Array.from(byScript, ([script, letters]) => {
    const entries = entriesWith(lexicon, letters);
    return {
      script,
      letters,
      words: entries.length,
      count: entries.reduce((sum, { count }) => sum + count, 0),
      examples: entries.slice(0, 5).map(({ word }) => word),
      ids: entries.map(({ id }) => id),
    };
  }).sort((a, b) => b.count - a.count || (a.script < b.script ? -1 : 1));
}

/** The words that contain one of these characters, the most frequent first. */
export function entriesWith(lexicon: Lexicon, letters: readonly string[]) {
  const wanted = new Set(letters);
  // Most words can be ruled out without taking them apart.
  const starts = new RegExp(`[${letters.map((letter) => `\\u{${letter.codePointAt(0)!.toString(16)}}`).join('')}]`, 'u');
  return lexicon.entries
    .filter(({ key }) => starts.test(key) && lettersOf(key).some((letter) => wanted.has(letter)))
    .sort((a, b) => b.count - a.count || a.id - b.id);
}

/** Finds places in the cleaned texts, which still have every mark and apostrophe as it was typed. */
class Surroundings {
  readonly #texts: string[];

  constructor({ sources }: Lexicon) {
    this.#texts = sources.map(({ text }) => text);
  }

  find(pattern: RegExp): Map<string, Found> {
    const found = new Map<string, Found>();
    for (const text of this.#texts) {
      for (const { 0: char, index } of text.matchAll(pattern)) {
        let entry = found.get(char);
        if (!entry) found.set(char, (entry = { char, count: 0, examples: [] }));
        entry.count++;
        if (entry.examples.length >= EXAMPLES) continue;
        const word = wordAround(text, index);
        if (!entry.examples.includes(word)) entry.examples.push(word);
      }
    }
    return found;
  }
}

/** The stretch between two spaces, without the punctuation around it. At most 40 characters on each side. */
function wordAround(text: string, index: number): string {
  const before = /\S*$/.exec(text.slice(Math.max(0, index - 40), index))![0];
  const after = /^\S*/.exec(text.slice(index, index + 40))![0];
  return (before + after).replace(/^[\p{Ps}\p{Pi}"„]+|[\p{Pe}\p{Pf}".,;:!?…،؟۔।]+$/gu, (cut) => (cut.includes(text[index]!) ? cut : ''));
}

const classOf = (chars: Iterable<string>) => `[${Array.from(chars, (char) => `\\u{${char.codePointAt(0)!.toString(16)}}`).join('')}]`;

/** One of these next to a letter on one side and to none on the other. */
const atEdge = (chars: string) =>
  new RegExp(`(?<![\\p{L}\\p{M}\\p{N}])${chars}(?=\\p{L})|(?<=[\\p{L}\\p{M}])${chars}(?![\\p{L}\\p{M}\\p{N}])`, 'gu');

function innerCharacters(project: Project, characters: readonly CharacterInfo[], surroundings: Surroundings): LetterFacts['inner'] {
  const { wordChars } = project.language;
  const candidates = characters.filter(({ issue }) => issue === 'digit' || issue === 'symbol').map(({ char }) => char);
  return [...new Set([...wordChars, ...candidates])].map((char) => {
    const info = characters.find((each) => each.char === char);
    const edge = surroundings.find(atEdge(classOf([char]))).get(char) ?? { char, count: 0, examples: [] };
    return { char, count: info?.count ?? 0, examples: info?.examples.slice(0, EXAMPLES) ?? [], edge };
  });
}

function marksOf(project: Project, letters: readonly CharacterInfo[], surroundings: Surroundings): FoundMark[] {
  const { ignoreChars } = project.language;
  const found = surroundings.find(new RegExp(`${MARKS.source}${ignoreChars === '' ? '' : `|${classOf(ignoreChars)}`}`, 'gu'));
  for (const char of ignoreChars) if (!found.has(char)) found.set(char, { char, count: 0, examples: [] });
  return [...found.values()]
    .map((mark) => ({
      ...mark,
      partOf: letters
        .filter(({ char }) => char.normalize('NFD').includes(mark.char) && !char.includes(mark.char))
        .slice(0, 5)
        .map(({ char }) => char),
    }))
    .sort((a, b) => b.count - a.count || (a.char < b.char ? -1 : 1));
}

/** What the words were before look-alike letters were swapped. Looked up in the text, because the word list has them repaired. */
function mixedWords(project: Project, lexicon: Lexicon): LetterFacts['mixed'] {
  const examples: LetterFacts['mixed']['examples'] = [];
  const seen = new Set<string>();
  let words = 0;
  for (const { text } of lexicon.sources) {
    if (!LATIN.test(text) || !OTHER.test(text)) continue;
    for (const [run] of text.matchAll(/[\p{L}\p{M}]+/gu)) {
      if (seen.has(run) || !isMixed(run)) continue;
      seen.add(run);
      const read = [...tokenize(run, project.language, { fixMixedScripts: true })][0]?.word;
      if (read === undefined || read === run.normalize('NFC')) continue;
      words++;
      if (examples.length < EXAMPLES) examples.push({ typed: composeText(run), read });
    }
  }
  return { words, examples };
}

const LATIN = /\p{Script=Latin}/u;
const OTHER = /(?!\p{Script=Latin})\p{Script_Extensions=Cyrillic}|[\p{Script=Greek}\p{Script=Armenian}]/u;
/** Only pairs of scripts that have letters of the same shape. */
const isMixed = (run: string) => LATIN.test(run) && OTHER.test(run) && scriptCounts(run).size > 1;

function capitalsOf({ entries, sources }: Lexicon): LetterFacts['capitals'] {
  const both = entries.filter(({ title, lower }) => title > 0 && lower > 0).sort((a, b) => b.count - a.count || a.id - b.id);
  // One or two letters show little.
  const best = both.find(({ key }) => lettersOf(key).length > 2) ?? both[0];
  if (best) return { example: best.word };
  return entries.some(({ title, upper, mixed }) => title + upper + mixed > 0) || sources.some(({ text }) => /\p{Lu}/u.test(text))
    ? { example: undefined }
    : null;
}
