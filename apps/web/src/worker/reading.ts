import {
  importFile, ImportError, importWordList, newSource, passingSpellings, wordKey, type EncodingPreview, type ImportProblem, type Project, type Source,
} from '@spellseed/core';
import { respell } from './respell.ts';

/** Why a file could not be read, fine enough to say what to do about it. */
export type ReadProblem = Exclude<ImportProblem, 'unsupported'> | 'pdf' | 'old-document' | 'word-list' | 'dictionary' | 'project' | 'unknown-kind' | 'no-letters';

/** The file does not say which letters its bytes stand for. Somebody has to look at the previews and choose. */
export interface NeedsEncoding {
  previews: EncodingPreview[];
}

export interface ReadText {
  source: Source;
  /** Characters that are lost in this file and show as "�". */
  damaged: number;
  /** One word per line, line after line: probably a word list and not a text. */
  looksLikeList: boolean;
}

export interface ReadList {
  title: string;
  words: string[];
  /** Words of the list about which somebody has decided already. They are not in `words`. */
  decided: number;
  /** How many of `words` occur in the texts. */
  inTexts: number;
  /** Lines without a single word. */
  skipped: number;
  /** Entries that this language's settings do not take as one word. */
  unfit: { count: number; examples: string[] };
  /** It was a Hunspell dictionary, whose endings are not in this file. */
  isDictionary: boolean;
}

const startsWith = (bytes: Uint8Array, text: string) => [...text].every((char, index) => bytes[index] === char.charCodeAt(0));

function problemOf({ code }: ImportError, name: string, bytes: Uint8Array): ReadProblem {
  if (code !== 'unsupported') return code;
  if (startsWith(bytes, '%PDF')) return 'pdf';
  if (startsWith(bytes, '{\\rtf') || /\.(doc|rtf)$/i.test(name)) return 'old-document';
  if (/\.(dic|aff)$/i.test(name)) return 'word-list';
  if (/\.(oxt|xpi)$/i.test(name)) return 'dictionary';
  return /\.spellseed$/i.test(name) ? 'project' : 'unknown-kind';
}

/** Turns what an import throws into a value: one bad file is an answer, not a failure of the program. */
function attempt<T>(name: string, bytes: Uint8Array, read: () => T): T | { problem: ReadProblem } {
  try {
    return read();
  } catch (error) {
    if (error instanceof ImportError) return { problem: problemOf(error, name, bytes) };
    throw error;
  }
}

export function readText(
  { language }: Project,
  { name, bytes, encoding }: { name: string; bytes: Uint8Array; encoding?: string | undefined },
): ReadText | NeedsEncoding | { problem: ReadProblem } {
  return attempt(name, bytes, () => {
    const file = importFile(name, bytes, encoding === undefined ? {} : { encoding });
    if (file.needsEncoding) return { previews: file.previews };
    if (!/\p{L}/u.test(file.text)) return { problem: 'no-letters' as const };
    const source = newSource({ title: file.title, text: file.text }, language);
    return { source, damaged: file.text.split('\ufffd').length - 1, looksLikeList: looksLikeList(file.text) };
  });
}

/** The text of a file that belongs to no project. */
export function readPlainText({ name, bytes, encoding }: { name: string; bytes: Uint8Array; encoding?: string | undefined }): { text: string } | NeedsEncoding | { problem: ReadProblem } {
  return attempt(name, bytes, () => {
    const file = importFile(name, bytes, encoding === undefined ? {} : { encoding });
    if (file.needsEncoding) return { previews: file.previews };
    return /\p{L}/u.test(file.text) ? { text: file.text } : { problem: 'no-letters' as const };
  });
}

const LEAST_LINES = 50;

function looksLikeList(text: string): boolean {
  const lines = text.split('\n').map((line) => line.trim()).filter((line) => line !== '');
  if (lines.length < LEAST_LINES) return false;
  const single = lines.filter((line) => !/[^\d\s,;]\s+[^\d\s,;]/.test(line)).length;
  return single >= 0.95 * lines.length && new Set(lines).size >= 0.9 * lines.length;
}

/** The words of a list as the project would spell them, and what will not go in. */
export function readList(
  project: Project,
  isInTexts: (word: string) => boolean,
  { name, bytes, encoding }: { name: string; bytes: Uint8Array; encoding?: string | undefined },
): ReadList | NeedsEncoding | { problem: ReadProblem } {
  return attempt(name, bytes, () => {
    const file = importWordList(name, bytes, encoding === undefined ? {} : { encoding });
    if (file.needsEncoding) return { previews: file.previews };
    const { language, clean, decisions } = project;
    const { casing } = language;
    const notYes = new Set([...decisions.values()].filter(({ verdict }) => verdict !== 'yes').map(({ word }) => wordKey(word, casing)));
    /** A yes to "Polish" leaves "polish" open; the other way round it holds for both. */
    const isDecided = (word: string): boolean =>
      notYes.has(wordKey(word, casing)) || passingSpellings(word, casing).some((spelling) => decisions.get(spelling)?.verdict === 'yes');
    const words = new Set<string>();
    const unfit: string[] = [];
    let decided = 0;
    for (const { as, word } of respell(file.words.map((listed) => listed.word), language, clean)) {
      if (word === null) unfit.push(as);
      else if (isDecided(word)) decided++;
      else words.add(word);
    }
    if (words.size === 0 && decided === 0) return { problem: 'no-letters' as const };
    return {
      title: file.title,
      words: [...words],
      decided,
      inTexts: [...words].filter(isInTexts).length,
      skipped: file.skipped,
      unfit: { count: unfit.length, examples: unfit.slice(0, 3) },
      isDictionary: /\.dic$/i.test(name),
    };
  });
}
