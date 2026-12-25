import type { LanguageSettings } from '../types.ts';
import { defaultLanguage, isLanguageTag } from '../text/language.ts';
import { leadingScript, scriptCounts, scriptOf, NO_SCRIPT } from '../text/scripts.ts';
import { compareWords } from '../util.ts';
import { usesTurkicCapitals, type DictionaryEntry, type HunspellModel } from './format.ts';

/** Enough entries to know how a dictionary writes its language. */
const ENTRIES_TO_LOOK_AT = 5000;
/** A sign in fewer entries than one in a hundred says nothing about the language. */
const OFTEN = 0.01;
const APOSTROPHES = ["'", '\u2019', '\u02bc', '\u02bb', '\ua78c'];

/**
 * How to cut a text into the words this dictionary has: from the language if it is known, and from the entries
 * themselves. Without a tag the language is "und" with the script of the words.
 */
export function languageOfDictionary(model: HunspellModel, tag?: string): LanguageSettings {
  const { entries, settings } = model;
  const step = Math.max(1, Math.floor(entries.length / ENTRIES_TO_LOOK_AT));
  const some = entries.filter((_, i) => i % step === 0);
  const script = leadingScript(scriptCounts(some.map(({ word }) => word).join(' '))) ?? 'Latn';
  const language = defaultLanguage(tagWithScript(tag ?? settings.get('LANG')?.split(/[.@]/)[0], script));

  const isOften = (char: string) => share(some, char) >= OFTEN;
  const apostrophe = APOSTROPHES.map((char) => [char, share(some, char)] as const).sort(([a, m], [b, n]) => n - m || compareWords(a, b))[0]!;
  if (apostrophe[1] > 0 && language.apostrophe !== null && !APOSTROPHES.slice(2).includes(language.apostrophe)) {
    language.wordChars = language.wordChars.replaceAll(language.apostrophe, apostrophe[0]);
    language.edgeChars = language.edgeChars.replaceAll(language.apostrophe, apostrophe[0]);
    language.apostrophe = apostrophe[0];
  }
  // What the dictionary spells, a text must keep.
  language.ignoreChars = [...language.ignoreChars].filter((char) => !isOften(char)).join('');
  const own = [...(settings.get('WORDCHARS') ?? '')].filter((char) => /[^\p{L}\p{M}\p{N}\s.,;:&%°§]/u.test(char) && scriptOf(char) === NO_SCRIPT);
  language.wordChars = [...new Set([...language.wordChars, ...own])].filter((char) => !language.ignoreChars.includes(char)).join('');
  if (usesTurkicCapitals(model)) language.casing = 'turkic';
  return language;
}

const share = (entries: readonly DictionaryEntry[], char: string) =>
  entries.length === 0 ? 0 : entries.filter(({ word }) => word.includes(char)).length / entries.length;

function tagWithScript(tag: string | undefined, script: string): string {
  const given = tag?.replaceAll('_', '-');
  if (given === undefined || !isLanguageTag(given) || !/^[a-z]{2,3}(-|$)/i.test(given)) return `und-${script}`;
  const { language, region } = new Intl.Locale(given);
  // The country says where a word is used, not how a text is cut into words.
  const usual = new Intl.Locale(given).maximize().script;
  return usual === undefined || usual === script ? language : `${language}-${script}${region ? `-${region}` : ''}`;
}
