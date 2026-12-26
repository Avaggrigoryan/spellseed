import { ALL, capitals, INITIAL, initial, lower } from './case.ts';
import { clean, find, isAccepted } from './check.ts';
import type { Dictionary, Rule } from './parse.ts';

/** Costs of mistakes. One plain mistake costs 1; likelier ones cost less. */
const ACCENT = 0.4;
const DOUBLED = 0.8;
const SWAPPED = 0.9;
/** People rarely get the first letter wrong. */
const FIRST_LETTER = 0.3;
/** A name is less likely than a common word when no capital was typed. */
const NAME = 0.2;
const TWO_WORDS = 1.6;

const LONGEST_INPUT = 60;
const MOST_LOOKUPS = 12;

export type Suggester = (input: string, max: number) => string[];

/** A question to the word list: which words are close to `text`, may take one of these rules, and what form does that give? */
interface Lookup {
  text: string;
  suffix?: Rule | undefined;
  prefix?: Rule | undefined;
}

export function createSuggester(dictionary: Dictionary): Suggester {
  const { alphabet, breaks, forbidden, noSuggest, prefixes, related, replacements, substandard, suffixes, turkic, words } = dictionary;

  /** Letter → the plain letter of its MAP group. Accents that only occur inside such groups become nothing. */
  const plain = new Map<string, string>();
  for (const letters of related) {
    for (const letter of letters) {
      const [first = '', ...accents] = letter;
      if (!plain.has(first)) plain.set(first, letters[0]!);
      for (const accent of accents) if (!plain.has(accent)) plain.set(accent, '');
    }
  }
  const plainOf = (letter: string) => plain.get(letter) ?? letter;

  /** Which letters occur, as 32 bits; a quick way to rule out most words. */
  const outline = (text: string) => {
    let bits = 0;
    let length = 0;
    for (const letter of text) {
      const simple = plainOf(letter);
      if (!simple) continue;
      bits |= 1 << (Math.imul(simple.codePointAt(0)!, 0x9e3779b1) >>> 27);
      length++;
    }
    return { bits, length };
  };

  // Built when the first suggestion is asked for, because many texts have no mistakes.
  let list: { words: string[]; small: string[]; bits: Int32Array; lengths: Uint8Array } | undefined;
  const wordList = () => {
    if (list) return list;
    const all = [...words.keys()];
    list = { words: all, small: all, bits: new Int32Array(all.length), lengths: new Uint8Array(all.length) };
    list.small = all.map((word) => (word === word.toLowerCase() ? word : lower(word, turkic)));
    for (let i = 0; i < all.length; i++) {
      const { bits, length } = outline(list.small[i]!);
      list.bits[i] = bits;
      list.lengths[i] = length;
    }
    return list;
  };

  /** Weighted number of mistakes between two words, or Infinity when it is above `limit`. */
  const distance = (typed: string[], meant: string[], limit: number): number => {
    const n = meant.length;
    let before: number[] = [];
    let previous = [0];
    /** Cost of a letter too many or too few in `text`. */
    const extra = (text: string[], i: number) => {
      const letter = text[i]!;
      if (plain.get(letter) === '') return ACCENT;
      return letter === text[i - 1] || letter === text[i + 1] ? DOUBLED : 1;
    };
    for (let j = 1; j <= n; j++) previous[j] = previous[j - 1]! + extra(meant, j - 1);
    for (let i = 1; i <= typed.length; i++) {
      const a = typed[i - 1]!;
      const row = [previous[0]! + extra(typed, i - 1)];
      let least = row[0]!;
      for (let j = 1; j <= n; j++) {
        const b = meant[j - 1]!;
        const change = a === b ? 0 : plainOf(a) === plainOf(b) ? ACCENT : 1;
        let cost = Math.min(previous[j - 1]! + change, previous[j]! + extra(typed, i - 1), row[j - 1]! + extra(meant, j - 1));
        if (i > 1 && j > 1 && a === meant[j - 2] && b === typed[i - 2]) cost = Math.min(cost, before[j - 2]! + SWAPPED);
        row[j] = cost;
        if (cost < least) least = cost;
      }
      if (least > limit) return Infinity;
      before = previous;
      previous = row;
    }
    const first = typed[0] && meant[0] && plainOf(typed[0]) !== plainOf(meant[0]) ? FIRST_LETTER : 0;
    return previous[n]! + first;
  };

  /** The dictionary's spelling of `text` if it may be suggested; names are found from small letters too. */
  const spelling = (text: string): string | undefined => {
    for (const form of [text, initial(text, turkic)]) {
      const entry = find(dictionary, form, true);
      if (entry && !entry.hidden && !entry.flags.includes(noSuggest) && !entry.flags.includes(forbidden)) return form;
    }
    return undefined;
  };

  /** Everything `text` could be a form of. */
  const lookups = (text: string): Lookup[] => {
    const found: Lookup[] = [];
    const undoSuffixes = (from: string, prefix?: Rule) => {
      for (const length of suffixes.lengths) {
        if (length >= from.length) break;
        const stem = from.slice(0, from.length - length);
        for (const suffix of suffixes.rules.get(from.slice(stem.length)) ?? []) {
          if (!prefix || suffix.cross.size > 0) found.push({ text: stem + suffix.strip, suffix, prefix });
        }
      }
    };
    for (const length of prefixes.lengths) {
      if (length >= text.length) break;
      for (const prefix of prefixes.rules.get(text.slice(0, length)) ?? []) {
        const base = prefix.strip + text.slice(length);
        found.push({ text: base, prefix });
        if (prefix.cross.size > 0) undoSuffixes(base, prefix);
      }
    }
    undoSuffixes(text);
    // The longest endings say most about what was meant.
    const weight = ({ prefix, suffix }: Lookup) => (prefix?.add.length ?? 0) + (suffix?.add.length ?? 0);
    return [{ text }, ...found.sort((a, b) => weight(b) - weight(a)).slice(0, MOST_LOOKUPS)];
  };

  const formOf = (word: string, { prefix, suffix }: Lookup): string | undefined => {
    if (prefix) {
      if (!word.startsWith(prefix.strip)) return undefined;
      word = prefix.add + word.slice(prefix.strip.length);
    }
    if (suffix) {
      if (!word.endsWith(suffix.strip)) return undefined;
      word = word.slice(0, word.length - suffix.strip.length) + suffix.add;
    }
    return word;
  };

  /** Suggestions for a word in small letters (or in capitals that mean something), best first. */
  const near = (word: string): string[] => {
    const typed = [...word];
    const typedSmall = [...lower(word, turkic)];
    // A second mistake in a short word leaves too little to go by, unless it is an accent.
    const limit = typed.length < 5 ? 1.9 : 2.5;
    const costs = new Map<string, number>();
    const offer = (found: string | undefined, cost?: number) => {
      if (found === undefined) return;
      const small = lower(found, turkic);
      cost ??= distance(typedSmall, [...small], limit) + (small === found ? 0 : NAME);
      if (cost <= limit && !(costs.get(found)! <= cost)) costs.set(found, cost);
    };

    offer(spelling(word), 0);
    offer(spelling(lower(word, turkic)), 0);
    for (const [from, to] of replacements) {
      const atStart = from.startsWith('^');
      const atEnd = from.endsWith('$');
      const wrong = from.slice(atStart ? 1 : 0, atEnd ? -1 : undefined);
      if (!wrong) continue;
      for (let at = word.indexOf(wrong); at >= 0; at = word.indexOf(wrong, at + 1)) {
        if ((atStart && at > 0) || (atEnd && at + wrong.length < word.length)) continue;
        const parts = (word.slice(0, at) + to + word.slice(at + wrong.length)).split(' ').map(spelling);
        if (!parts.includes(undefined)) offer(parts.join(' '), atStart && atEnd ? 0 : ACCENT);
      }
    }

    const tryOut = (from: number, to: number, instead: string) => {
      offer(spelling(typed.slice(0, from).join('') + instead + typed.slice(to).join('')));
    };
    for (let i = 0; i <= typed.length; i++) {
      for (const letter of alphabet) {
        tryOut(i, i, letter);
        if (i < typed.length) tryOut(i, i + 1, letter);
      }
      if (i < typed.length) tryOut(i, i + 1, '');
      if (i + 1 < typed.length) tryOut(i, i + 2, typed[i + 1]! + typed[i]!);
      if (i >= 2 && i <= typed.length - 2) {
        const pair = [typed.slice(0, i), typed.slice(i)].map((part) => spelling(part.join('')));
        if (!pair.includes(undefined)) offer(pair.join(' '), TWO_WORDS);
      }
    }

    const known = wordList();
    for (const lookup of lookups(word)) {
      const { bits, length } = outline(lookup.text);
      const meant = [...lookup.text];
      for (let i = 0; i < known.words.length; i++) {
        const difference = known.lengths[i]! - length;
        if (difference > 2 || difference < -2 || bitCount(known.bits[i]! ^ bits) > 4) continue;
        const cost = distance(meant, [...known.small[i]!], limit);
        if (cost > limit) continue;
        const form = formOf(known.words[i]!, lookup);
        // Checked as a whole: the word may not take this ending, or may be one never to suggest.
        if (form !== undefined && spelling(form) === form) offer(form);
      }
    }
    // With a close match at hand, distant ones only get in the way.
    const least = Math.min(...costs.values());
    const isSmall = typed[0] === typed[0]!.toLowerCase();
    /** Whether `found` is only the capitalised spelling of another word in the list. */
    const isVariant = (found: string) => words.get(found)?.flags.includes(substandard);
    const startsAlike = (found: string) => (found[0] === word[0] ? 0 : 1);
    return [...costs]
      .filter(([found, cost]) => cost <= least + 1 && !(isSmall && isVariant(found)))
      .sort(([a, x], [b, y]) => x - y || startsAlike(a) - startsAlike(b) || a.length - b.length || (a < b ? -1 : 1))
      .map(([found]) => found);
  };

  /** Suggestions for the one part of a hyphenated word that is not known. */
  const nearParts = (word: string): string[] => {
    const parts = word.split('-');
    const unknown = parts.filter((part) => !isAccepted(dictionary, part));
    if (parts.length < 2 || unknown.length !== 1 || !breaks.includes('-')) return [];
    const at = parts.indexOf(unknown[0]!);
    return near(unknown[0]!).map((found) => parts.map((part, index) => (index === at ? found : part)).join('-'));
  };

  return (input, max) => {
    const { word } = clean(dictionary, input);
    if (!word || word.length > LONGEST_INPUT) return [];
    const kind = capitals(word);
    const small = kind === INITIAL || kind === ALL ? lower(word, turkic) : word;
    const locale = turkic ? 'tr' : 'en';
    const dress = (found: string): string => {
      const [first = ''] = found;
      const dressed =
        kind === ALL ? found.toLocaleUpperCase(locale)
        : kind === INITIAL ? first.toLocaleUpperCase(locale) + found.slice(first.length)
        : found;
      return found.includes(' ') || isAccepted(dictionary, dressed) ? dressed : found;
    };
    const found = [...nearParts(small), ...near(small)].map(dress);
    return [...new Set(found)].filter((suggestion) => suggestion !== word).slice(0, max);
  };
}

function bitCount(bits: number): number {
  bits -= (bits >>> 1) & 0x55555555;
  bits = (bits & 0x33333333) + ((bits >>> 2) & 0x33333333);
  return Math.imul((bits + (bits >>> 4)) & 0x0f0f0f0f, 0x01010101) >>> 24;
}
