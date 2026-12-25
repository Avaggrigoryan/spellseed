import type { LanguageSettings } from '@spellseed/core';
import { CliError } from '../errors.ts';
import type { Answer } from './change.ts';
import { asWord } from './words.ts';

/** Review lists as tables, for people who would rather work in a spreadsheet. docs/CLI.md explains the columns. */

const COLUMNS = ['word', 'count', 'why', 'sentence', 'answer', 'correction', 'note'] as const;
type ColumnName = (typeof COLUMNS)[number];

export interface SheetRow {
  word: string;
  count: number;
  why: string;
  sentence: string;
  answer: string;
  correction: string;
  note: string;
}

export type SheetFormat = 'tsv' | 'csv';

/**
 * Spreadsheets run a cell that begins with one of these as a formula. A backslash in front, the same as in the
 * files of a project, makes it plain text, and is taken off again when the table comes back.
 */
const DEFUSE = /^(?=["=+\-@\\])/;
const DEFUSED = /^\\(?=["=+\-@\\])/;

const oneLine = (text: string): string => text.replace(/[\p{Cc}\u2028\u2029]+/gu, ' ').trim();

/** What is left of a text when it comes back with a table. */
export const asCell = (text: string): string => oneLine(text).normalize('NFC');

function cell(value: string, format: SheetFormat): string {
  const safe = oneLine(value).replace(DEFUSE, '\\');
  return format === 'csv' && /[",;]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

/** `mark` puts a byte order mark first: without it, Excel takes the letters for something else. */
export function writeSheet(rows: readonly SheetRow[], format: SheetFormat, mark: boolean): string {
  const between = format === 'csv' ? ',' : '\t';
  const lines = rows.map((row) => COLUMNS.map((name) => cell(String(row[name]), format)).join(between));
  const end = format === 'csv' ? '\r\n' : '\n';
  return (mark ? '\ufeff' : '') + [COLUMNS.join(between), ...lines].map((line) => line + end).join('');
}

function decode(bytes: Uint8Array, name: string): string {
  const encoding = bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le' : bytes[0] === 0xfe && bytes[1] === 0xff ? 'utf-16be' : 'utf-8';
  try {
    return new TextDecoder(encoding, { fatal: true }).decode(bytes);
  } catch {
    throw new CliError(
      `${name} is not saved as Unicode, so letters may have been lost.`,
      'Save it again. In Excel choose "CSV UTF-8" as the file type, in LibreOffice choose the character set "Unicode (UTF-8)".',
    );
  }
}

interface Line {
  /** Where it begins in the file, counted from 1. */
  number: number;
  cells: string[];
}

/** Reads cells between separators, with or without quotation marks, which may hold separators and line ends. */
function splitTable(text: string, separator: string): Line[] {
  const lines: Line[] = [];
  let line: Line = { number: 1, cells: [] };
  let number = 1;
  let value = '';
  let isQuoted = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i]!;
    if (char === '\n') number++;
    if (isQuoted) {
      if (char !== '"') value += char;
      else if (text[i + 1] === '"') value += text[i++];
      else isQuoted = false;
    } else if (char === '"' && value === '') {
      isQuoted = true;
    } else if (char === separator || char === '\n') {
      line.cells.push(value);
      value = '';
      if (char === '\n') {
        lines.push(line);
        line = { number, cells: [] };
      }
    } else {
      value += char;
    }
  }
  if (value !== '' || line.cells.length > 0) lines.push({ ...line, cells: [...line.cells, value] });
  return lines;
}

const ANSWERS: Record<string, Answer['verdict']> = {
  yes: 'yes', y: 'yes', true: 'yes', 1: 'yes', no: 'no', n: 'no', false: 'no', 0: 'no', later: 'later', l: 'later', open: 'open',
};

export interface SheetResult {
  answers: Answer[];
  /** Rows nobody filled in. */
  empty: number;
  problems: { line: number; text: string }[];
}

/** `has` says which columns the table has. One without corrections or notes says nothing about them. */
function readRow(cells: Record<ColumnName, string>, has: (column: ColumnName) => boolean, language: LanguageSettings): Answer | string | null {
  const answer = cells.answer.toLowerCase();
  const correction = cells.correction;
  if (answer === '' && correction === '') return null;
  const word = asWord(cells.word, language);
  if (word === null) return cells.word === '' ? 'There is no word in this row.' : `"${cells.word}" is not one word in this language.`;
  const verdict = answer === '' ? 'no' : Object.hasOwn(ANSWERS, answer) ? ANSWERS[answer]! : undefined;
  if (verdict === undefined) return `The answer for ${word} is "${cells.answer}". It can be yes, no, later or open.`;
  const note = has('note') ? { note: cells.note || null } : {};
  if (correction === '') return { word, verdict, ...(has('correction') ? { fix: null } : {}), ...note };
  if (verdict !== 'no') return `${word} has a correction, and the answer is "${cells.answer}". A correction goes with no.`;
  const fix = asWord(correction, language);
  if (fix === null) return `The correction for ${word} is not one word in this language: "${correction}".`;
  if (fix === word) return `The correction for ${word} is the word itself.`;
  return { word, verdict, fix, ...note };
}

/** Reads a table that came back. Rows that cannot be understood are named, and do not stop the others. */
export function readSheet(bytes: Uint8Array, name: string, language: LanguageSettings): SheetResult {
  const text = decode(bytes, name).replace(/^\ufeff/, '').replace(/\r\n?/g, '\n');
  const heading = text.split('\n', 1)[0]!;
  // Spreadsheets write semicolons in countries where the comma belongs to numbers.
  const separator = ['\t', ';', ','].find((candidate) => heading.includes(candidate)) ?? '\t';
  const [first, ...lines] = splitTable(text, separator);
  const names = (first?.cells ?? []).map((cell) => cell.trim().toLowerCase());
  if (!names.includes('word') || !(names.includes('answer') || names.includes('correction'))) {
    throw new CliError(
      `${name} is not a review list: its first line has to name the columns "word" and "answer".`,
      'Make one with: spellseed words <project> --export words.tsv',
    );
  }

  const result: SheetResult = { answers: [], empty: 0, problems: [] };
  for (const { number, cells } of lines) {
    if (cells.every((cell) => cell.trim() === '')) continue;
    const row = Object.fromEntries(COLUMNS.map((column) => {
      const value = cells[names.indexOf(column)] ?? '';
      return [column, value.trim().replace(DEFUSED, '').normalize('NFC')];
    })) as Record<ColumnName, string>;
    const answer = readRow(row, (column) => names.includes(column), language);
    if (answer === null) result.empty++;
    else if (typeof answer === 'string') result.problems.push({ line: number, text: answer });
    else result.answers.push(answer);
  }
  return result;
}
