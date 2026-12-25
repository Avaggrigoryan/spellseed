import { DEFAULT_ENCODING, decoderFor, type Decoder } from './encoding.ts';
import { DictionaryError } from './errors.ts';

/** How flags are written: one character each, two characters each, or numbers between commas. */
export type FlagStyle = 'char' | 'long' | 'num' | 'utf-8';

/** A file with every byte kept, so that a changed copy differs only where something was changed. */
export interface HunspellFile {
  bytes: Uint8Array;
  /** Where each line starts in `bytes`, with one more entry for the end of the file. Line ends belong to their line. */
  starts: Uint32Array;
  /** The decoded lines without their line ends and without a byte-order mark. */
  lines: string[];
  hasByteOrderMark: boolean;
}

export interface AffixRule {
  strip: string;
  add: string;
  /** Flags of further endings that the result may take, or that say something about it. */
  flags: readonly string[];
  /** As written, "." when there is none. */
  condition: string;
  /** Index into `lines` of the affix file. */
  line: number;
}

/** All rules under one flag. */
export interface AffixGroup {
  kind: 'PFX' | 'SFX';
  flag: string;
  /** May be combined with an affix at the other end of the word. */
  cross: boolean;
  /** The number of rules the header promises; null when it is not a number. */
  declared: number | null;
  rules: AffixRule[];
  line: number;
}

export interface DictionaryEntry {
  word: string;
  flags: readonly string[];
  /** What follows the word and its flags: grammatical notes and the space before them. */
  notes: string;
  /** Index into `lines` of the word list. */
  line: number;
}

/** REP, MAP, ICONV and the like: a line with the number of rows, then the rows. */
export interface AffixTable {
  /** null when the number was forgotten; then the first line is a row itself. */
  declared: number | null;
  rows: { fields: string[]; line: number }[];
  line: number;
}

/** A Hunspell dictionary as found, for checking and repairing it. */
export interface HunspellModel {
  aff: HunspellFile;
  dic: HunspellFile;
  /** As named in the affix file. */
  encoding: string;
  flagStyle: FlagStyle;
  /** Directives with a single value, "FORBIDDENWORD" → "!". The first one counts, as in Hunspell. */
  settings: Map<string, string>;
  tables: Map<string, AffixTable>;
  affixes: AffixGroup[];
  /** Lines of the affix file that belong to a table or affix group but cannot be read. */
  unreadable: number[];
  /** The number on the first line of the word list; null when there is none. */
  declaredCount: number | null;
  entries: DictionaryEntry[];
}

const TABLES = new Set(['REP', 'MAP', 'ICONV', 'OCONV', 'BREAK', 'PHONE', 'CHECKCOMPOUNDPATTERN', 'COMPOUNDRULE', 'AF', 'AM']);

/** Far beyond any real dictionary; the largest known ones have around 20 MB. */
const LARGEST_FILE = 200_000_000;

/** Reads any Hunspell dictionary, in the encoding it declares. */
export function parseHunspell(affBytes: Uint8Array, dicBytes: Uint8Array): HunspellModel {
  if (affBytes.length > LARGEST_FILE || dicBytes.length > LARGEST_FILE) {
    throw new DictionaryError('too-large', 'This dictionary is larger than 200 MB. That cannot be a word list.');
  }
  // The directives themselves are plain ASCII in every encoding.
  const ascii = new TextDecoder('latin1').decode(affBytes);
  const encoding = /(?:^(?:\u00ef\u00bb\u00bf)?|\n)SET[ \t]+(\S+)/.exec(ascii)?.[1] ?? DEFAULT_ENCODING;
  const decoder = decoderFor(encoding);
  const aff = readFile(affBytes, decoder);
  const model: HunspellModel = {
    aff,
    dic: readFile(dicBytes, decoder),
    encoding,
    flagStyle: 'char',
    settings: new Map(),
    tables: new Map(),
    affixes: [],
    unreadable: [],
    declaredCount: null,
    entries: [],
  };
  readAffixFile(model);
  readWordFile(model);
  return model;
}

function readFile(bytes: Uint8Array, decoder: Decoder): HunspellFile {
  const starts = [0];
  for (let end = bytes.indexOf(10); end >= 0; end = bytes.indexOf(10, end + 1)) starts.push(end + 1);
  // A file that ends with a line end has no further line behind it.
  if (starts.at(-1) !== bytes.length) starts.push(bytes.length);
  const hasByteOrderMark = bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf;
  const text = decoder.decode(hasByteOrderMark ? bytes.subarray(3) : bytes);
  const lines = text.split('\n').map((line) => (line.endsWith('\r') ? line.slice(0, -1) : line));
  lines.length = starts.length - 1;
  return { bytes, starts: Uint32Array.from(starts), lines, hasByteOrderMark };
}

function readAffixFile(model: HunspellModel): void {
  const { aff, settings, tables, affixes, unreadable } = model;
  // Flags are written in the style of the FLAG line, wherever it stands.
  const style = aff.lines.find((line) => /^FLAG[ \t]/.test(line))?.split(/[ \t]+/)[1]?.toLowerCase();
  if (style === 'long' || style === 'num' || style === 'utf-8') model.flagStyle = style;

  const groups = new Map<string, AffixGroup>();
  aff.lines.forEach((text, line) => {
    const fields = text.replace(/[ \t]+$/, '').split(/[ \t]+/);
    const [name = '', first = ''] = fields;
    if (name === 'SFX' || name === 'PFX') {
      const id = `${name} ${first}`;
      const group = groups.get(id);
      // Two groups may share a flag, each with a header of its own.
      // Only a rule that swaps numbers could look like a header, and then there is something behind it.
      const isHeader = isGroupHeader(fields) && (fields.length < 5 || group === undefined || group.rules.length >= (group.declared ?? Infinity));
      if (!group || isHeader) {
        if (!isHeader) return void unreadable.push(line);
        const opened: AffixGroup = { kind: name, flag: first, cross: fields[2] === 'Y', declared: wholeNumber(fields[3]), rules: [], line };
        groups.set(id, opened);
        affixes.push(opened);
        return;
      }
      if (fields.length < 4) return void unreadable.push(line);
      const [add = '', flags] = splitFlags(fields[3]!);
      group.rules.push({
        strip: fields[2] === '0' ? '' : fields[2]!,
        add: add === '0' ? '' : add,
        flags: readFlags(model, flags),
        condition: fields[4] ?? '.',
        line,
      });
    } else if (TABLES.has(name)) {
      const table = tables.get(name);
      const row = { fields: fields.slice(1), line };
      const declared = wholeNumber(first);
      if (table) table.rows.push(row);
      else tables.set(name, { declared, rows: declared === null && first !== '' ? [row] : [], line });
    } else if (/^[A-Z][A-Z_]+$/.test(name) && !settings.has(name)) {
      settings.set(name, first);
    }
  });
}

/** "SFX A Y 12", also when the number was forgotten. */
function isGroupHeader(fields: string[]): boolean {
  return /^[YN]$/.test(fields[2] ?? '') && /^\d+$/.test(fields[3] ?? '0');
}

function wholeNumber(text: string | undefined): number | null {
  return text !== undefined && /^\d+$/.test(text) ? Number(text) : null;
}

function readWordFile(model: HunspellModel): void {
  const { dic, entries } = model;
  const count = /^\s*(\d+)/.exec(dic.lines[0] ?? '');
  model.declaredCount = count ? Number(count[1]) : null;
  /** By the flags as written: a big list has few different combinations. */
  const known = new Map<string, readonly string[]>();
  // Where the number was forgotten, the list begins at once.
  for (let line = count ? 1 : 0; line < dic.lines.length; line++) {
    const text = dic.lines[line]!;
    const end = notesStart(text);
    const [word, flagText = ''] = splitFlags(text.slice(0, end));
    if (word === '') continue;
    let flags = known.get(flagText);
    if (!flags) known.set(flagText, (flags = readFlags(model, flagText)));
    entries.push({ word, flags, notes: text.slice(end), line });
  }
}

/** Where the grammatical notes begin: at a tab or, in newer files, at something like " po:noun". */
function notesStart(text: string): number {
  const tab = text.indexOf('\t');
  const end = tab < 0 ? text.length : tab;
  if (!text.includes(':')) return end;
  const note = text.search(/ +[a-z]{2}:/);
  return note < 0 ? end : Math.min(note, end);
}

/** "word/flags", where "\\/" is a slash that belongs to the word. */
export function splitFlags(text: string): [word: string, flags?: string] {
  let slash = text.indexOf('/', 1);
  while (slash > 0 && text[slash - 1] === '\\') slash = text.indexOf('/', slash + 1);
  if (slash < 0) return [text.replaceAll('\\/', '/')];
  return [text.slice(0, slash).replaceAll('\\/', '/'), text.slice(slash + 1)];
}

function readFlags(model: HunspellModel, text = ''): readonly string[] {
  if (text === '') return [];
  const aliases = model.tables.get('AF');
  if (aliases && /^\d+$/.test(text)) return flagList(aliases.rows[Number(text) - 1]?.fields[0] ?? '', model.flagStyle);
  return flagList(text, model.flagStyle);
}

export function flagList(text: string, style: FlagStyle): string[] {
  if (style === 'num') return text.split(',').filter(Boolean);
  if (style === 'long') return text.match(/..?/gsu) ?? [];
  return [...text];
}

/** The flag that a directive such as FORBIDDENWORD or NEEDAFFIX names. */
export function flagOf(model: HunspellModel, directive: string): string | undefined {
  return flagList(model.settings.get(directive) ?? '', model.flagStyle)[0];
}

/** Whether Hunspell pairs i with İ and ı with I in this dictionary. */
export function usesTurkicCapitals({ settings }: HunspellModel): boolean {
  return /^(tr|tr_TR|az|az_AZ|crh)$/.test(settings.get('LANG') ?? '');
}
