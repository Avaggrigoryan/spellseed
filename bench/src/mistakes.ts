import { lowerCase, seededRandom, titleCase, tokenize, wordKey, type LanguageSettings, type Lexicon } from '@spellseed/core';
import { typoMaker } from '../../packages/core/src/measure/typos.ts';

export interface PlantedText {
  text: string;
  /** Wrong spellings that came in by chance, each almost always once: a slip of the finger. */
  slips: string[];
  /** Wrong spellings that somebody uses again and again. */
  habits: string[];
  /** Running words that were changed. */
  changed: number;
}

/** Shorter words are left alone: one letter changed in them mostly gives another real word. */
const MIN_LETTERS = 4;
/**
 * One planted mistake in five is a habit. In the treebanks where linguists marked the mistakes of
 * the writers, wrong spellings that occur three times or more are rarer than that, so this is a
 * stricter test for a rule that trusts repetition.
 */
const HABITS = 0.2;
/** Only for words this frequent, and in a quarter of the places, as if one writer in four had the habit. */
const HABIT_MIN_COUNT = 8;
const HABIT_SHARE = 0.25;

/**
 * Puts one-letter mistakes into a text: neighbours swapped, a letter dropped, added or changed.
 * Never makes a word that the text itself has, because nobody could tell that it is a mistake.
 *
 * @param rate mistakes per running word, for example 0.01
 * @param lexicon the words of the same text
 */
export function plantMistakes(text: string, lexicon: Lexicon, language: LanguageSettings, rate: number, seed: number): PlantedText {
  const { casing } = language;
  const random = seededRandom(seed);
  const misspell = typoMaker(lexicon.entries, casing, random);
  // A hyphen or apostrophe that moved to the edge of a word is no longer part of it.
  const isNewWord = (written: string): boolean => {
    const [token] = tokenize(written, language);
    return token?.word === written && !lexicon.byKey.has(wordKey(written, casing));
  };
  const words = [...tokenize(text, language)].filter(({ word }) => [...word].length >= MIN_LETTERS);
  const wanted = lexicon.totalTokens * rate;

  const places = new Map<string, number[]>();
  words.forEach(({ word }, i) => {
    const key = wordKey(word, casing);
    const known = places.get(key);
    if (known) known.push(i);
    else places.set(key, [i]);
  });

  const replacement = new Map<number, string>();
  const habits = new Set<string>();
  const usual = new Set<string>();
  // Drawing places and not words makes a frequent word as much more likely to be hit as it is more frequent.
  for (let tries = 0; tries < words.length && replacement.size < wanted * HABITS; tries++) {
    const key = wordKey(words[Math.floor(random() * words.length)]!.word, casing);
    const all = places.get(key)!;
    if (all.length < HABIT_MIN_COUNT || usual.has(key)) continue;
    const wrong = misspell(key);
    if (wrong === null || !isNewWord(wrong)) continue;
    usual.add(key);
    for (const place of all) {
      if (random() >= HABIT_SHARE) continue;
      replacement.set(place, likeOriginal(words[place]!.word, wrong, language));
      habits.add(wordKey(wrong, casing));
    }
  }

  const slips = new Set<string>();
  for (let tries = 0; tries < words.length && replacement.size < wanted; tries++) {
    const place = Math.floor(random() * words.length);
    const wrong = misspell(words[place]!.word);
    if (replacement.has(place) || wrong === null || !isNewWord(wrong) || habits.has(wordKey(wrong, casing))) continue;
    replacement.set(place, wrong);
    slips.add(wordKey(wrong, casing));
  }

  let out = '';
  let end = 0;
  for (const [place, wrong] of [...replacement].sort((a, b) => a[0] - b[0])) {
    const token = words[place]!;
    out += text.slice(end, token.start) + wrong;
    end = token.end;
  }
  return { text: out + text.slice(end), slips: [...slips], habits: [...habits], changed: replacement.size };
}

/** Gives the wrong spelling the capital of the word it replaces. */
function likeOriginal(original: string, wrong: string, { casing }: LanguageSettings): string {
  const [first = ''] = original;
  return first === lowerCase(first, casing) ? wrong : titleCase(wrong, casing);
}
