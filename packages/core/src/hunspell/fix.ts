import { blocksOf, firstGap, hasAnnouncement, type Block } from './blocks.ts';
import { encoderFor } from './encoding.ts';
import { FileEdit } from './file-edit.ts';
import { parseHunspell, splitFlags, type HunspellModel } from './format.ts';
import { entryKey, lettersMissingFromTry, type LintCode } from './lint.ts';

/** What can be put right without knowing the language, and without losing anything Hunspell reads today. */
export const FIXES = [
  'no-encoding',
  'byte-order-mark',
  'unreadable-line',
  'wrong-rule-count',
  'wrong-table-count',
  'interrupted-rules',
  'flags-need-utf-8',
  'missing-word-count',
  'wrong-word-count',
  'duplicate-entry',
  'stray-space',
  'missing-from-try',
] as const satisfies LintCode[];

export type FixCode = (typeof FIXES)[number];

export interface FixedDictionary {
  aff: Uint8Array;
  dic: Uint8Array;
  /** How many places each fix changed. A fix that found nothing it can do is not in here. */
  fixed: Map<FixCode, number>;
}

/**
 * Puts mistakes right that `lintHunspell` finds. Every line that need not change keeps its bytes. Rules, words and
 * notes all stay: a line that Hunspell cannot read becomes a comment, and only exact repetitions are left out.
 */
export function fixHunspell(model: HunspellModel, codes: Iterable<FixCode> = FIXES): FixedDictionary {
  const wanted = new Set(codes);
  if (wanted.delete('no-encoding') && !model.settings.has('SET') && isUtf8(model)) {
    // Everything read so far was read with the wrong letters, so start again.
    const aff = declareEncoding(model, 'UTF-8');
    const rest = fixHunspell(parseHunspell(aff, model.dic.bytes), wanted);
    return { ...rest, fixed: new Map([['no-encoding', 1], ...rest.fixed]) };
  }
  const fixer = new Fixer(model, wanted);
  fixer.fixAffixFile();
  fixer.fixWordFile();
  return fixer.finish();
}

const ascii = (text: string) => new TextEncoder().encode(text);

function isUtf8({ aff, dic }: HunspellModel): boolean {
  const decoder = new TextDecoder('utf-8', { fatal: true });
  try {
    decoder.decode(aff.bytes);
    decoder.decode(dic.bytes);
    return true;
  } catch {
    return false;
  }
}

/**
 * The affix file with a line that names the encoding, for one that has none. Behind the comments at the top, which are
 * mostly about the authors and the licence.
 */
export function declareEncoding({ aff }: HunspellModel, encoding: string): Uint8Array {
  const edit = new FileEdit(aff);
  const first = aff.lines.findIndex((text) => !/^\s*(#|$)/.test(text));
  edit.insert(Math.max(first, 0), ascii(`SET ${encoding}`));
  return edit.finish();
}

class Fixer {
  readonly #model: HunspellModel;
  readonly #wanted: ReadonlySet<FixCode>;
  readonly #aff: FileEdit;
  readonly #dic: FileEdit;
  readonly #fixed = new Map<FixCode, number>();

  constructor(model: HunspellModel, wanted: ReadonlySet<FixCode>) {
    this.#model = model;
    this.#wanted = wanted;
    this.#aff = new FileEdit(model.aff);
    this.#dic = new FileEdit(model.dic);
  }

  fixAffixFile(): void {
    const { aff } = this.#model;
    if (this.#wants('byte-order-mark') && aff.hasByteOrderMark) {
      this.#aff.dropByteOrderMark();
      this.#count('byte-order-mark');
    }
    if (this.#wants('flags-need-utf-8') && this.#needsUtf8Flags()) {
      this.#aff.insert(this.#lineAfter('SET'), ascii('FLAG UTF-8'));
      this.#count('flags-need-utf-8');
    }
    if (this.#wants('missing-from-try')) this.#completeTry();
    if (this.#wants('unreadable-line')) {
      for (const line of this.#model.unreadable) {
        this.#aff.replace(line, joined(ascii('# '), this.#aff.bytesOf(line)));
        this.#count('unreadable-line');
      }
    }
    for (const block of blocksOf(this.#model)) {
      this.#closeGaps(block);
      this.#correctCount(block);
    }
  }

  fixWordFile(): void {
    const { declaredCount, dic, entries } = this.#model;
    if (this.#wants('byte-order-mark') && dic.hasByteOrderMark) {
      this.#dic.dropByteOrderMark();
      this.#count('byte-order-mark');
    }
    if (this.#wants('stray-space')) this.#trimWords();
    const repeated = this.#wants('duplicate-entry') ? this.#dropRepetitions() : 0;

    const isMissing = !declaredCount && (entries.length > 0 || declaredCount === null);
    const code = isMissing ? 'missing-word-count' : 'wrong-word-count';
    const isWrong = declaredCount !== entries.length;
    if (isWrong && this.#wants(code)) this.#count(code);
    else if (repeated === 0) return;
    // With words left out the number has to follow in any case.
    const number = ascii(String(entries.length - repeated));
    if (declaredCount === null) this.#dic.insertFirst(number);
    else this.#dic.replace(0, withNumber(this.#dic.bytesOf(0), 0, number));
  }

  finish(): FixedDictionary {
    return { aff: this.#aff.finish(), dic: this.#dic.finish(), fixed: this.#fixed };
  }

  #wants(code: FixCode): boolean {
    return this.#wanted.has(code);
  }

  #count(code: FixCode, places = 1): void {
    if (places > 0) this.#fixed.set(code, (this.#fixed.get(code) ?? 0) + places);
  }

  /** Moves rules up to those they belong to. What stood between them, mostly a comment, follows behind. */
  #closeGaps(block: Block): void {
    const gap = firstGap(block);
    if (gap === undefined) return;
    if (!this.#wants(this.#model.unreadable.includes(gap) ? 'unreadable-line' : 'interrupted-rules')) return;
    for (const row of block.rows.filter((line) => line > gap)) {
      this.#aff.insert(gap, this.#aff.bytesOf(row));
      this.#aff.remove(row);
    }
    if (!this.#model.unreadable.includes(gap)) this.#count('interrupted-rules');
  }

  #correctCount(block: Block): void {
    const code = block.isTable ? 'wrong-table-count' : 'wrong-rule-count';
    if (!this.#wants(code) || block.declared === block.rows.length || this.#hasSecondStart(block)) return;
    const number = ascii(String(block.rows.length));
    if (hasAnnouncement(block)) {
      // "REP 12", but "SFX A Y 12".
      this.#aff.replace(block.line, withNumber(this.#aff.bytesOf(block.line), block.isTable ? 1 : 3, number));
    } else {
      this.#aff.insert(block.line, joined(ascii(`${block.name} `), number));
    }
    this.#count(code);
  }

  /** Two tables of the same kind. Which of them is meant is not for a program to say. */
  #hasSecondStart({ name, isTable }: Block): boolean {
    if (!isTable || name === 'AF') return false;
    return this.#model.tables.get(name)!.rows.some(({ fields }) => fields.length === 1 && /^\d+$/.test(fields[0]!));
  }

  #needsUtf8Flags(): boolean {
    const { affixes, encoding, entries, flagStyle, settings } = this.#model;
    if (flagStyle !== 'char' || settings.has('FLAG') || !/^utf-?8$/i.test(encoding)) return false;
    let isBeyondAscii = false;
    const look = (flags: readonly string[]) => {
      for (const flag of flags) {
        // Hunspell has two bytes for a flag, too few for the rarest characters.
        if (flag.length > 1) return false;
        if (flag > '\x7f') isBeyondAscii = true;
      }
      return true;
    };
    const isPossible = affixes.every(({ flag, rules }) => look([flag]) && rules.every(({ flags }) => look(flags))) && entries.every(({ flags }) => look(flags));
    return isPossible && isBeyondAscii;
  }

  #completeTry(): void {
    const { aff, encoding } = this.#model;
    const letters = lettersMissingFromTry(this.#model);
    const bytes = encoderFor(encoding)(letters.join(''));
    if (letters.length === 0 || bytes === null) return;
    const line = aff.lines.findIndex((text) => /^TRY([ \t]|$)/.test(text));
    if (line < 0) {
      this.#aff.insert(this.#lineAfter('SET', 'FLAG'), joined(ascii('TRY '), bytes));
    } else {
      const old = this.#aff.bytesOf(line);
      const [start, end] = fieldAt(old, 1);
      this.#aff.replace(line, start === end ? joined(ascii('TRY '), bytes) : joined(old.subarray(0, end), bytes, old.subarray(end)));
    }
    this.#count('missing-from-try');
  }

  #lineAfter(...directives: string[]): number {
    const { lines } = this.#model.aff;
    return Math.max(...directives.map((name) => lines.findIndex((text) => new RegExp(`^${name}[ \\t]`).test(text)))) + 1;
  }

  #dropRepetitions(): number {
    const seen = new Set<string>();
    let dropped = 0;
    for (const entry of this.#model.entries) {
      const key = entryKey(this.#wants('stray-space') ? { ...entry, word: trimmed(entry.word) } : entry);
      if (seen.has(key)) {
        this.#dic.remove(entry.line);
        dropped++;
      }
      seen.add(key);
    }
    this.#count('duplicate-entry', dropped);
    return dropped;
  }

  #trimWords(): void {
    const { dic, encoding, entries } = this.#model;
    const encode = encoderFor(encoding);
    for (const { word, notes, line } of entries) {
      const bare = trimmed(word);
      if (bare === word) continue;
      const text = dic.lines[line]!;
      const [, flags] = splitFlags(text.slice(0, text.length - notes.length));
      const bytes = encode(bare.replaceAll('/', '\\/') + (flags === undefined ? '' : `/${flags}`) + notes);
      if (bare === '' || bytes === null) continue;
      this.#dic.replace(line, bytes);
      this.#count('stray-space');
    }
  }
}

const trimmed = (word: string) => word.replace(/^[ \t]+|[ \t]+$/g, '');

const isSpace = (byte: number | undefined) => byte === 32 || byte === 9;

/** Where a field of a line begins and ends. Spaces are the same byte in every encoding Hunspell knows. */
function fieldAt(line: Uint8Array, index: number): [start: number, end: number] {
  let end = 0;
  for (let i = 0; ; i++) {
    let start = end;
    while (isSpace(line[start])) start++;
    end = start;
    while (end < line.length && !isSpace(line[end])) end++;
    if (i === index || end === line.length) return i === index ? [start, end] : [end, end];
  }
}

/** The line with another number in the given field, or with the number added where it is missing. */
function withNumber(line: Uint8Array, index: number, number: Uint8Array): Uint8Array {
  const [start, end] = fieldAt(line, index);
  if (start === end) return joined(line, ascii(' '), number);
  let digits = start;
  while (digits < end && line[digits]! >= 48 && line[digits]! <= 57) digits++;
  return joined(line.subarray(0, start), number, line.subarray(digits));
}

function joined(...parts: Uint8Array[]): Uint8Array {
  const all = new Uint8Array(parts.reduce((length, part) => length + part.length, 0));
  let at = 0;
  for (const part of parts) {
    all.set(part, at);
    at += part.length;
  }
  return all;
}
