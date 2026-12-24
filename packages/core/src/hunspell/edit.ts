import { lowerCase } from '../util.ts';
import { Affixing } from './affixing.ts';
import { encoderFor } from './encoding.ts';
import { DictionaryError } from './errors.ts';
import { flagOf, usesTurkicCapitals, type FlagStyle, type HunspellFile, type HunspellModel } from './format.ts';
import { meaningfulFlags } from './lint.ts';

export type EditCode =
  | 'added'
  | 'already-there'
  | 'allowed-again'
  | 'not-writable'
  | 'not-in-encoding'
  | 'removed'
  | 'forbidden'
  | 'forms-kept'
  | 'already-forbidden'
  | 'is-a-capital'
  | 'not-found';

/** What was done about one word, for the person who asked for it. */
export interface EditNote {
  word: string;
  code: EditCode;
  /** Plain English for the command line. */
  text: string;
}

export interface EditedDictionary {
  aff: Uint8Array;
  dic: Uint8Array;
  notes: EditNote[];
}

/**
 * Adds and removes words in a dictionary that others maintain. Every line that need not change keeps its bytes, so
 * that the maintainers see a small difference.
 */
export function editHunspell(model: HunspellModel, { add = [], remove = [] }: { add?: readonly string[]; remove?: readonly string[] }): EditedDictionary {
  const editor = new Editor(model);
  const wanted = distinct(add);
  for (const word of distinct(remove)) if (!wanted.has(word)) editor.remove(word);
  for (const word of wanted) editor.add(word);
  return editor.finish();
}

const distinct = (words: readonly string[]) => new Set(words.map((word) => word.trim().normalize('NFC')));

class Editor {
  readonly #model: HunspellModel;
  readonly #affixing: Affixing;
  readonly #encode: (text: string) => Uint8Array | null;
  readonly #aff: FileEdit;
  readonly #dic: FileEdit;
  readonly #notes: EditNote[] = [];
  /** Lines of the word list that go away. */
  readonly #dropped = new Set<number>();
  /** New words by the text of their line, so that nothing is written twice. */
  readonly #written = new Set<string>();
  #forbidden: { flag: string | undefined; suffix?: string };
  #countChange = 0;

  constructor(model: HunspellModel) {
    this.#model = model;
    this.#affixing = new Affixing(model);
    this.#encode = encoderFor(model.encoding);
    this.#aff = new FileEdit(model.aff);
    this.#dic = new FileEdit(model.dic);
    this.#forbidden = { flag: flagOf(model, 'FORBIDDENWORD') };
  }

  add(word: string): void {
    if (!this.#isWritable(word)) return;
    const entries = this.#affixing.entriesOf(word).filter(({ line }) => !this.#dropped.has(line));
    const refusals = entries.filter(({ flags }) => this.#isForbidden(flags));
    for (const { line } of refusals) this.#drop(line);
    const isThere = entries.length > refusals.length && !this.#needsMore(word);
    if (isThere || this.#written.has(word)) {
      if (refusals.length > 0) this.#note(word, 'allowed-again', 'was refused by a line of its own. That line is gone, so it is accepted again.');
      else this.#note(word, 'already-there', 'is already in the list.');
      return;
    }
    this.#write(word);
    this.#note(word, 'added', 'was added.');
  }

  remove(word: string): void {
    const apart = word.normalize('NFD');
    if (this.#affixing.entriesOf(word).length === 0 && this.#affixing.entriesOf(apart).length > 0) word = apart;
    const entries = this.#affixing.entriesOf(word);
    if (entries.some(({ flags }) => this.#isForbidden(flags))) {
      this.#note(word, 'already-forbidden', 'is already refused.');
      return;
    }
    const origin = this.#affixing.originOf(word);
    const hasForms = entries.some((entry) => this.#affixing.hasForms(entry));
    const isElsewhere = origin !== undefined || hasForms || this.#mayBeCompound(word);
    if (!isElsewhere) {
      for (const { line } of entries) this.#drop(line);
      const small = this.#acceptedInSmallLetters(word);
      if (small !== undefined) this.#note(word, 'is-a-capital', `is ${entries.length > 0 ? 'still ' : ''}accepted because "${small}" is. Remove that instead.`);
      else if (entries.length > 0) this.#note(word, 'removed', 'was removed.');
      else this.#note(word, 'not-found', 'is not in the list, and no rule makes it.');
      return;
    }
    if (!this.#isWritable(word)) return;
    // Lines with flags may still serve forms and compounds. The refusal stands before them, because Hunspell goes by
    // the first line of a word.
    this.#write(word, this.#forbid(), entries[0]?.line);
    for (const { flags, line } of entries) if (flags.length === 0) this.#drop(line);
    if (hasForms) this.#note(word, 'forms-kept', 'is now refused by a line of its own (FORBIDDENWORD). The forms that rules make from it are still accepted.');
    else if (origin) this.#note(word, 'forbidden', `comes from "${origin.word}" by a rule, so it is now refused by a line of its own (FORBIDDENWORD).`);
    else this.#note(word, 'forbidden', 'could be put together from other words, so it is now refused by a line of its own (FORBIDDENWORD).');
  }

  #acceptedInSmallLetters(word: string): string | undefined {
    const small = lowerCase(word, usesTurkicCapitals(this.#model) ? 'turkic' : 'default');
    if (small === word) return undefined;
    const isAccepted = this.#affixing.entriesOf(small).some(({ line }) => !this.#dropped.has(line)) || this.#affixing.originOf(small) !== undefined;
    return isAccepted ? small : undefined;
  }

  finish(): EditedDictionary {
    const { declaredCount, dic, entries } = this.#model;
    if (this.#dic.isChanged) {
      const count = String(entries.length + this.#countChange);
      const bare = this.#encode(count)!;
      // Hunspell loads nothing without the number, so a missing one is put in.
      if (declaredCount === null) this.#dic.insertFirst(bare);
      else this.#dic.replace(0, this.#encode(dic.lines[0]!.replace(/\d+/, count)) ?? bare);
    }
    return { aff: this.#aff.finish(), dic: this.#dic.finish(), notes: this.#notes };
  }

  #note(word: string, code: EditCode, text: string): void {
    this.#notes.push({ word, code, text: `"${word}" ${text}` });
  }

  #isForbidden(flags: readonly string[]): boolean {
    return this.#forbidden.flag !== undefined && flags.includes(this.#forbidden.flag);
  }

  /** True when the lines of a word only serve its forms or compounds, so that the word itself is not accepted. */
  #needsMore(word: string): boolean {
    const bound = ['NEEDAFFIX', 'PSEUDOROOT', 'ONLYINCOMPOUND'].map((name) => flagOf(this.#model, name)).filter((flag) => flag !== undefined);
    return this.#affixing.entriesOf(word).every(({ flags }) => this.#isForbidden(flags) || bound.some((flag) => flags.includes(flag)));
  }

  /** Whether other words together could make this one. Hunspell decides that by rules too many to repeat here. */
  #mayBeCompound(word: string): boolean {
    const { settings, tables } = this.#model;
    const compounds = ['COMPOUNDFLAG', 'COMPOUNDBEGIN'].some((name) => settings.has(name)) || tables.has('COMPOUNDRULE');
    return compounds || (/.-./u.test(word) && tables.get('BREAK')?.declared !== 0);
  }

  #isWritable(word: string): boolean {
    if (word === '' || /[\p{Cc}\p{Cs}\\]| [a-z]{2}:/u.test(word)) {
      this.#note(word, 'not-writable', 'cannot be a word in a dictionary.');
    } else if (this.#encode(word) === null) {
      this.#note(word, 'not-in-encoding', `has letters that do not exist in ${this.#model.encoding}, the encoding of this dictionary. Convert the dictionary to UTF-8 first.`);
    } else return true;
    return false;
  }

  #write(word: string, flags = '', before?: number): void {
    // A slash would begin the flags.
    const line = this.#encode(word.replaceAll('/', '\\/') + flags)!;
    if (before === undefined) this.#dic.append(line);
    else this.#dic.insert(before, line);
    if (flags === '') this.#written.add(word);
    this.#countChange++;
  }

  #drop(line: number): void {
    if (this.#dropped.has(line)) return;
    this.#dropped.add(line);
    this.#dic.remove(line);
    this.#countChange--;
  }

  /** "/" and the flag that makes Hunspell refuse a word, which the affix file may have to be taught first. */
  #forbid(): string {
    if (this.#forbidden.suffix !== undefined) return this.#forbidden.suffix;
    const { aff, flagStyle, tables } = this.#model;
    let { flag } = this.#forbidden;
    if (flag === undefined) {
      flag = freeFlag(this.#model);
      // After FLAG, which says how flags are written.
      const at = Math.max(...['SET', 'FLAG'].map((name) => aff.lines.findIndex((text) => new RegExp(`^${name}[ \\t]`).test(text))));
      this.#aff.insert(at + 1, this.#encode(`FORBIDDENWORD ${flag}`)!);
    }
    let suffix = `/${flag}`;
    const aliases = tables.get('AF');
    if (aliases) {
      // The word list then gives the number of a line in the AF table instead of flags.
      let index = aliases.rows.findIndex(({ fields }) => fields[0] === flag);
      if (index < 0) {
        index = aliases.rows.length;
        this.#aff.insert((aliases.rows.at(-1)?.line ?? aliases.line) + 1, this.#encode(`AF ${flag}`)!);
        this.#aff.replace(aliases.line, this.#encode(`AF ${index + 1}`)!);
      }
      suffix = `/${index + 1}`;
    }
    this.#forbidden = { flag, suffix };
    return suffix;
  }
}

/** A flag that means nothing yet, in the style of the dictionary. */
function freeFlag(model: HunspellModel): string {
  const used = meaningfulFlags(model);
  for (const { flags } of model.entries) for (const flag of flags) used.add(flag);
  for (const { rules } of model.affixes) for (const { flags } of rules) for (const flag of flags) used.add(flag);
  for (const flag of possibleFlags(model.flagStyle)) if (!used.has(flag)) return flag;
  throw new DictionaryError('no-free-flag', 'Every flag of this dictionary has a meaning already, so there is none left to mark refused words. Add a FORBIDDENWORD line yourself.');
}

function* possibleFlags(style: FlagStyle): Generator<string> {
  if (style === 'num') {
    // 65,510 and up mean something to Hunspell itself.
    for (let number = 65_000; number > 0; number--) yield String(number);
    return;
  }
  const signs = '!*+~=%&$@;:?-_<>|"\'^';
  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  for (const a of signs + letters) {
    if (style === 'long') for (const b of signs + letters) yield a + b;
    else yield a;
  }
}

/** Changes lines of a file and leaves the bytes of all others alone. */
class FileEdit {
  readonly #file: HunspellFile;
  readonly #changes = new Map<number, Uint8Array | null>();
  /** New lines, by the line they stand before. */
  readonly #inserted = new Map<number, Uint8Array[]>();

  constructor(file: HunspellFile) {
    this.#file = file;
  }

  get isChanged(): boolean {
    return this.#changes.size > 0 || this.#inserted.size > 0;
  }

  replace(line: number, content: Uint8Array): void {
    this.#changes.set(line, content);
  }

  remove(line: number): void {
    this.#changes.set(line, null);
  }

  insert(before: number, content: Uint8Array): void {
    const others = this.#inserted.get(before);
    if (others) others.push(content);
    else this.#inserted.set(before, [content]);
  }

  insertFirst(content: Uint8Array): void {
    this.#inserted.set(0, [content, ...(this.#inserted.get(0) ?? [])]);
  }

  append(content: Uint8Array): void {
    this.insert(this.#file.lines.length, content);
  }

  finish(): Uint8Array {
    const { bytes, starts, lines, hasByteOrderMark } = this.#file;
    if (!this.isChanged) return bytes;
    const hasCarriageReturns = bytes[starts[1]! - 2] === 13;
    const lineEnd = hasCarriageReturns ? [13, 10] : [10];
    const parts: ArrayLike<number>[] = [];
    let last: number | undefined = 10;
    const push = (part: ArrayLike<number>) => {
      if (part.length === 0) return;
      parts.push(part);
      last = part[part.length - 1];
    };
    if (hasByteOrderMark) parts.push(bytes.subarray(0, 3));
    for (let line = 0; line <= lines.length; line++) {
      for (const content of this.#inserted.get(line) ?? []) {
        // The last line of the file may lack its end.
        if (last !== 10) push(lineEnd);
        push(content);
        push(lineEnd);
      }
      if (line === lines.length) break;
      const start = starts[line]! + (line === 0 && hasByteOrderMark ? 3 : 0);
      const old = bytes.subarray(start, starts[line + 1]);
      const change = this.#changes.get(line);
      if (change === undefined) push(old);
      else if (change !== null) {
        push(change);
        push(old.subarray(trimmedLength(old)));
      }
    }
    const result = new Uint8Array(parts.reduce((length, part) => length + part.length, 0));
    let at = 0;
    for (const part of parts) {
      result.set(part, at);
      at += part.length;
    }
    return result;
  }
}

/** Without the line end. */
function trimmedLength(line: Uint8Array): number {
  if (line.at(-1) !== 10) return line.length;
  return line.at(-2) === 13 ? line.length - 2 : line.length - 1;
}
