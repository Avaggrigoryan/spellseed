import { ALL, capitals, initial, MIXED } from './case.ts';

/** What one line of the word list says about a word. Words with the same flags share the object. */
export interface Entry {
  flags: readonly number[];
  /**
   * Added next to words like "iPhone" so that IPHONE is found (as "Iphone").
   * Does not count when only the first letter was typed as a capital.
   */
  hidden: boolean;
  /** The next line for the same word. */
  next?: Entry | undefined;
}

/** All rules that take the same letters away and add the same letters, whatever their flags. */
export interface Rule {
  strip: string;
  add: string;
  flags: Set<number>;
  /** Those flags whose rules may be combined with one at the other end of the word. */
  cross: Set<number>;
}

export interface AffixTable {
  /** By the added letters. */
  rules: Map<string, Rule[]>;
  /** The lengths of the keys of `rules`, shortest first. */
  lengths: number[];
}

export interface Dictionary {
  words: Map<string, Entry>;
  prefixes: AffixTable;
  suffixes: AffixTable;
  fullStrip: boolean;
  turkic: boolean;
  noSuggest: number;
  forbidden: number;
  /** Marks lines that repeat a word with capitals. */
  substandard: number;
  /** Characters that are skipped in everything that is typed. */
  ignore: Set<string>;
  breaks: string[];
  /** Input conversions, sorted. */
  conversions: [from: string, to: string][];
  /** Finds out quickly whether any of them can apply. */
  convertible: RegExp | undefined;
  replacements: [from: string, to: string][];
  /** Groups of letters that are easily taken for each other. */
  related: string[][];
  /** The letters of the language, most frequent first. */
  alphabet: string[];
}

/** The values of LANG that make Hunspell pair i with İ and ı with I. */
const TURKIC = /^(tr|tr_TR|az|az_AZ|crh)$/;

export function parse(aff: string, dic: string): Dictionary {
  const dictionary: Dictionary = {
    words: new Map(),
    prefixes: { rules: new Map(), lengths: [] },
    suffixes: { rules: new Map(), lengths: [] },
    fullStrip: false,
    turkic: false,
    noSuggest: -1,
    forbidden: -1,
    substandard: -1,
    ignore: new Set(),
    breaks: ['-', '^-', '-$'],
    conversions: [],
    convertible: undefined,
    replacements: [],
    related: [],
    alphabet: [],
  };
  readAffixes(aff, dictionary);
  readWords(dic, dictionary);
  return dictionary;
}

function lines(text: string): string[] {
  return text.replace(/^\ufeff/, '').split(/\r?\n/);
}

function readAffixes(aff: string, into: Dictionary): void {
  /** Tables begin with a line that gives their size; affix classes also say there whether they combine. */
  const headers = new Map<string, string>();
  for (const line of lines(aff)) {
    const [name = '', a = '', b = '', c = ''] = line.split(/[ \t]+/);
    const isAffix = name === 'SFX' || name === 'PFX';
    const table = isAffix ? name + a : name;
    const header = headers.get(table);
    if (header === undefined) headers.set(table, b);
    const isRow = header !== undefined;

    if (isAffix) {
      if (isRow) addRule(name === 'SFX' ? into.suffixes : into.prefixes, +a, header === 'Y', part(b, into), part(c, into));
    } else if (name === 'LANG') into.turkic = TURKIC.test(a);
    else if (name === 'TRY') into.alphabet = [...a];
    else if (name === 'IGNORE') into.ignore = new Set(a);
    else if (name === 'FULLSTRIP') into.fullStrip = true;
    else if (name === 'NOSUGGEST') into.noSuggest = +a;
    else if (name === 'FORBIDDENWORD') into.forbidden = +a;
    else if (name === 'SUBSTANDARD') into.substandard = +a;
    else if (name === 'BREAK') {
      if (isRow) into.breaks.push(a);
      else into.breaks = [];
    } else if (isRow && name === 'ICONV') into.conversions.push([a, b]);
    else if (isRow && name === 'REP') into.replacements.push([a, b.replaceAll('_', ' ')]);
    else if (isRow && name === 'MAP') into.related.push(group(a));
  }
  into.conversions.sort(([a], [b]) => (a < b ? -1 : 1));
  if (into.conversions.length > 0) {
    const starts = into.conversions.map(([from]) => `\\u{${(from.codePointAt(0) ?? 0).toString(16)}}`);
    into.convertible = new RegExp(`[${starts.join('')}]`, 'u');
  }
  for (const table of [into.prefixes, into.suffixes]) {
    table.lengths = [...new Set([...table.rules.keys()].map((add) => add.length))].sort((a, b) => a - b);
  }
}

/** "0" stands for nothing at all. */
function part(text: string, { ignore }: Dictionary): string {
  return text === '0' ? '' : without(text, ignore);
}

export function without(text: string, ignore: Set<string>): string {
  if (ignore.size === 0) return text;
  return Array.from(text, (char) => (ignore.has(char) ? '' : char)).join('');
}

/** "aá(ọ́)" → a, á, ọ́ */
function group(text: string): string[] {
  return Array.from(text.matchAll(/\(([^)]+)\)|./gu), ([single, letter]) => letter ?? single);
}

function addRule(table: AffixTable, flag: number, crosses: boolean, strip: string, add: string): void {
  const rules = table.rules.get(add) ?? [];
  const rule = rules.find((known) => known.strip === strip) ?? { strip, add, flags: new Set(), cross: new Set() };
  rule.flags.add(flag);
  if (crosses) rule.cross.add(flag);
  // Among rules that add the same letters, Hunspell tries the last one in the file first.
  table.rules.set(add, [rule, ...rules.filter((other) => other !== rule)]);
}

function readWords(dic: string, into: Dictionary): void {
  const { words, turkic, ignore, forbidden } = into;
  /** By the flags as written: a big list has few different combinations. */
  const shared = new Map<string, Entry>();

  const add = (word: string, flagText: string, hidden: boolean) => {
    const key = flagText + (hidden ? 'h' : '');
    let entry = shared.get(key);
    if (!entry) shared.set(key, (entry = { flags: flagText ? flagText.split(',').map(Number) : [], hidden }));
    const known = words.get(word);
    if (!known || (known.hidden && !hidden)) words.set(word, entry);
    else if (!hidden) words.set(word, append(known, entry));
    return entry;
  };

  const all = lines(dic);
  // The first line is the number of words.
  for (let i = 1; i < all.length; i++) {
    const line = all[i]!;
    let end = line.indexOf('\t');
    if (end < 0) end = line.length;
    let slash = line.indexOf('/', 1);
    while (slash > 0 && line[slash - 1] === '\\') slash = line.indexOf('/', slash + 1);
    const cut = slash < 0 || slash > end ? end : slash;
    const flagText = line.slice(cut + 1, end);
    const word = without(line.slice(0, cut).replaceAll('\\/', '/'), ignore);
    if (!word) continue;
    const { flags } = add(word, flagText, false);
    if (word === word.toLowerCase() || flags.includes(forbidden)) continue;
    const kind = capitals(word);
    if (kind === MIXED || (kind === ALL && flagText)) add(initial(word, turkic), flagText, true);
  }
}

function append(first: Entry, last: Entry): Entry {
  return { ...first, next: first.next ? append(first.next, last) : last };
}
