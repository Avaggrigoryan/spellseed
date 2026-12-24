import { ALL, capitals, INITIAL, initial, lower } from './case.ts';
import { without, type Dictionary, type Entry } from './parse.ts';

/** Hunspell answers "no" to longer input without looking. Counted in bytes of UTF-8. */
const MAX_BYTES = 300;

/** Words with more break points than this are not taken apart. */
const MAX_BREAKS = 9;

/** Accepts exactly what Hunspell 1.7.2 accepts, in the same order of steps, for dictionaries that Spellseed writes. */
export function isAccepted(dictionary: Dictionary, input: string, depth = 0): boolean {
  // Every level uses up a break point, unless a conversion that produces hyphens keeps making new ones.
  if (depth > MAX_BREAKS || tooLong(input)) return false;
  const { turkic } = dictionary;
  const { word, dotted } = clean(dictionary, input);
  // Most words of a text are in the list just as they are written.
  const own = dictionary.words.get(word);
  if (own && !own.hidden && !own.flags.includes(dictionary.forbidden)) return true;
  if (!word || isNumber(word)) return true;

  let forbidden = false;
  const has = (text: string, onlyInitial = false): boolean => {
    // Again, because a mark to ignore may only have appeared with the change to small letters.
    const entry = find(dictionary, without(text, dictionary.ignore), onlyInitial);
    if (!entry?.flags.includes(dictionary.forbidden)) return entry !== undefined;
    forbidden = true;
    return false;
  };

  const kind = capitals(word);
  /** What is left to be taken apart at hyphens: Hunspell continues with the last spelling it tried. */
  let rest = word;
  if (kind !== INITIAL) {
    if (has(word) || (dotted && has(word + '.'))) return true;
  }
  if (kind === ALL && word.includes("'")) {
    // D'ARTAGNAN may be d'Artagnan, SANT'ELIA may be Sant'Elia.
    rest = lower(word, turkic);
    // Hunspell looks up the place of the apostrophe before the change to small letters, in bytes. With İ and ı, which
    // take more or fewer bytes than their partners, it then cuts somewhere else, or in the middle of a letter.
    const cut = indexOfByte(rest, byteLength(word.slice(0, word.indexOf("'") + 1)));
    if (cut < 0) return false;
    if (cut < rest.length) {
      const name = initial(rest.slice(cut), turkic);
      if (has(rest.slice(0, cut) + name)) return true;
      rest = initial(rest.slice(0, cut), turkic) + name;
      if (has(rest)) return true;
    }
  }
  if (kind === INITIAL || kind === ALL) {
    const onlyInitial = kind === INITIAL;
    const dottedI = rest.startsWith('İ');
    rest = onlyInitial ? word : dottedI && !turkic ? 'İ' + lower(word, turkic).slice(1) : initial(word, turkic);
    // Under Turkic casing Hunspell garbles İSTANBUL at this step, so it never finds İstanbul.
    const found = !(dottedI && turkic && kind === ALL) && has(rest, onlyInitial);
    if (forbidden) return false;
    if (found) return true;
    if (!dottedI || turkic) {
      const small = lower(word, turkic);
      rest = initial(word, turkic);
      if (has(small) || (dotted && (has(small + '.') || has(rest + '.', onlyInitial)))) return true;
    }
  }
  return !forbidden && breaksIntoWords(dictionary, rest, depth + 1);
}

function tooLong(text: string): boolean {
  return text.length * 3 >= MAX_BYTES && byteLength(text) >= MAX_BYTES;
}

function byteLength(text: string): number {
  let bytes = 0;
  // Half of a surrogate pair counts as 2, which makes 4 for the pair.
  for (let i = 0; i < text.length; i++) bytes += text[i]! < '\x80' ? 1 : text[i]! < '\u0800' || /[\ud800-\udfff]/.test(text[i]!) ? 2 : 3;
  return bytes;
}

/** The index of the character that starts at this byte, the length when it lies behind the end, -1 inside a character. */
function indexOfByte(text: string, byte: number): number {
  let index = 0;
  while (byte > 0 && index < text.length) byte -= byteLength(text[index++]!);
  return byte < 0 ? -1 : index;
}

/** Applies input conversions, drops ignored marks, leading spaces and the full stops at the end. */
export function clean(dictionary: Dictionary, input: string): { word: string; dotted: boolean } {
  const text = without(convert(dictionary, input), dictionary.ignore);
  let start = 0;
  let end = text.length;
  while (text[start] === ' ') start++;
  while (end > start && text[end - 1] === '.') end--;
  return { word: text.slice(start, end), dotted: end < text.length };
}

function isNumber(word: string): boolean {
  return /^[0-9]+([.,-][0-9]+)*$/.test(word);
}

function convert({ conversions, convertible }: Dictionary, text: string): string {
  if (!convertible?.test(text)) return text;
  let out = '';
  for (let i = 0; i < text.length; ) {
    // This search can miss a match when one entry begins with another. Hunspell searches the same way,
    // and finding more than it does would make this checker disagree with it.
    let match: [string, string] | undefined;
    let from = 0;
    let to = conversions.length - 1;
    while (from <= to) {
      const middle = (from + to) >> 1;
      const candidate = conversions[middle]!;
      const here = text.substr(i, candidate[0].length);
      if (here < candidate[0]) to = middle - 1;
      else {
        if (here === candidate[0]) match = candidate;
        from = middle + 1;
      }
    }
    out += match ? match[1] : text[i];
    i += match ? match[0].length : 1;
  }
  return out;
}

/**
 * The entry that makes `text` a word: its own, or that of the word it is a form of.
 * @param onlyInitial the word was typed with nothing but its first letter as a capital, so hidden entries do not count
 */
export function find(dictionary: Dictionary, text: string, onlyInitial = false): Entry | undefined {
  if (!text) return undefined;
  const own = dictionary.words.get(text);
  if (own && !(onlyInitial && own.hidden)) return own;
  const base = findForm(dictionary, text);
  return onlyInitial && base?.hidden ? undefined : base;
}

/** Undoes prefixes first, then suffixes, as Hunspell does; the first match decides. */
function findForm(dictionary: Dictionary, text: string): Entry | undefined {
  const { prefixes, suffixes, words, fullStrip } = dictionary;
  const least = fullStrip ? 0 : 1;
  for (const length of prefixes.lengths) {
    if (text.length - length < least) break;
    for (const rule of prefixes.rules.get(text.slice(0, length)) ?? []) {
      const base = rule.strip + text.slice(length);
      const entry = withFlag(words.get(base), rule.flags);
      if (entry) return entry;
      if (rule.cross.size === 0) continue;
      const both = findSuffixed(dictionary, base, least, rule.cross);
      if (both) return both;
    }
  }
  return suffixes.lengths.length > 0 ? findSuffixed(dictionary, text, least) : undefined;
}

/** @param prefix flags of the prefix that was already taken off; the word must have one of them too */
function findSuffixed({ suffixes, words }: Dictionary, text: string, least: number, prefix?: Set<number>): Entry | undefined {
  for (const length of suffixes.lengths) {
    const stem = text.length - length;
    if (stem < least) break;
    for (const rule of suffixes.rules.get(text.slice(stem)) ?? []) {
      const entry = withFlag(words.get(text.slice(0, stem) + rule.strip), prefix ? rule.cross : rule.flags, prefix);
      if (entry) return entry;
    }
  }
  return undefined;
}

function withFlag(entry: Entry | undefined, wanted: Set<number>, alsoWanted?: Set<number>): Entry | undefined {
  for (; entry; entry = entry.next) {
    if (hasAny(entry.flags, wanted) && (!alsoWanted || hasAny(entry.flags, alsoWanted))) return entry;
  }
  return undefined;
}

function hasAny(flags: readonly number[], wanted: Set<number>): boolean {
  for (const flag of flags) if (wanted.has(flag)) return true;
  return false;
}

/** "foo-bar" when foo and bar are words. Tries the second and the first break point only, like Hunspell. */
function breaksIntoWords(dictionary: Dictionary, text: string, depth: number): boolean {
  const { breaks } = dictionary;
  const length = text.length;
  let points = 0;
  for (const mark of breaks) points += text.split(mark).length - 1;
  if (points > MAX_BREAKS) return false;

  for (const mark of breaks) {
    const size = mark.length - 1;
    if (size === 0 || size >= length) continue;
    if (mark[0] === '^' && text.startsWith(mark.slice(1)) && isAccepted(dictionary, text.slice(size), depth)) return true;
    if (mark.endsWith('$') && text.endsWith(mark.slice(0, -1)) && isAccepted(dictionary, text.slice(0, -size), depth)) return true;
  }
  const inside = (at: number, mark: string) => at > 0 && at < length - mark.length;
  const splitsAt = (at: number, mark: string) =>
    isAccepted(dictionary, text.slice(at + mark.length), depth) && isAccepted(dictionary, text.slice(0, at), depth);
  for (const mark of breaks) {
    const first = text.indexOf(mark);
    if (!inside(first, mark)) continue;
    const second = text.indexOf(mark, first + 1);
    if (splitsAt(inside(second, mark) ? second : first, mark)) return true;
  }
  for (const mark of breaks) {
    const first = text.indexOf(mark);
    if (inside(first, mark) && splitsAt(first, mark)) return true;
  }
  return false;
}
