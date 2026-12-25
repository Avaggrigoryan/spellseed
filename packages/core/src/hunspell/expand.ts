import { compareWords } from '../util.ts';
import { Affixing } from './affixing.ts';
import { DictionaryError } from './errors.ts';
import { CAPITALS } from './flags.ts';
import { flagOf, parseHunspell, type HunspellModel } from './format.ts';

/**
 * All words a dictionary accepts, sorted by code point, without the capitalised variants. Meant for dictionaries that
 * `compileDictionary` wrote; of others it leaves out compound words. Throws when there would be more than `limit`.
 */
export function expandDictionary(aff: string, dic: string, limit = 5_000_000): string[] {
  const encoder = new TextEncoder();
  const model = parseHunspell(encoder.encode(aff.replace(/(^\ufeff?|\n)SET[ \t][^\n]*/, '$1SET UTF-8')), encoder.encode(dic));
  const affixing = new Affixing(model);
  const forbidden = flagOf(model, 'FORBIDDENWORD');
  const isOurs = flagOf(model, 'SUBSTANDARD') === String(CAPITALS);
  const found = new Set<string>();
  const removed = new Set<string>();
  for (const entry of model.entries) {
    if (isOurs && entry.flags.includes(String(CAPITALS))) continue;
    if (forbidden !== undefined && entry.flags.includes(forbidden)) removed.add(entry.word);
    else for (const form of affixing.forms(entry)) found.add(form);
    if (found.size > limit) {
      throw new DictionaryError('too-many-forms', `This dictionary accepts more than ${limit} words, too many to list.`);
    }
  }
  for (const word of removed) found.delete(word);
  return [...found].sort(compareWords);
}

/** Enough of the forms of one entry to choose from; some words have thousands. */
const FORMS_TO_CHOOSE_FROM = 300;

/**
 * Words the rules describe, taken evenly from the whole list, the same ones each time. Asking Hunspell about them
 * shows how much of a dictionary really works.
 */
export function sampleForms(model: HunspellModel, most = 2000): string[] {
  const affixing = new Affixing(model);
  const forbidden = flagOf(model, 'FORBIDDENWORD');
  const { entries } = model;
  const found = new Set<string>();
  const step = Math.max(1, (2 * entries.length) / most);
  for (let i = 0; i < entries.length && found.size < most; i = Math.floor(i + step)) {
    const entry = entries[i]!;
    if (forbidden !== undefined && entry.flags.includes(forbidden)) continue;
    const forms: string[] = [];
    for (const form of affixing.forms(entry)) if (forms.push(form) === FORMS_TO_CHOOSE_FROM) break;
    for (const at of [i, i * 7919 + 1]) if (forms.length > 0) found.add(forms[at % forms.length]!);
  }
  return [...found].slice(0, most);
}
