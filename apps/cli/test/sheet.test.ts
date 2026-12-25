import { defaultLanguage } from '@spellseed/core';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { readSheet, writeSheet, type SheetRow } from '../src/project/sheet.ts';

const welsh = defaultLanguage('cy');
const bytes = (text: string): Uint8Array => new TextEncoder().encode(text);
const read = (text: string | Uint8Array, language = welsh) => readSheet(typeof text === 'string' ? bytes(text) : text, 'words.csv', language);
const row = (more: Partial<SheetRow>): SheetRow => ({ word: 'llyfr', count: 2, why: '', sentence: '', answer: '', correction: '', note: '', ...more });

describe('review sheets', () => {
  it('can be filled in and read again', () => {
    const table = writeSheet([row({ sentence: 'Mae "llyfr", yma.' }), row({ word: 'ysgol' })], 'csv', true);
    expect(table).toBe('\ufeffword,count,why,sentence,answer,correction,note\r\nllyfr,2,,"Mae ""llyfr"", yma.",,,\r\nysgol,2,,,,,\r\n');
    expect(read(table)).toEqual({ answers: [], empty: 2, problems: [] });
    expect(read(table.replace('ysgol,2,,,,,', 'ysgol,2,,,yes,,from class 3')).answers).toEqual([{ word: 'ysgol', verdict: 'yes', fix: null, note: 'from class 3' }]);
  });

  it('say that a correction or a note is to go only when there is a column for it', () => {
    expect(read('word,answer\nllyfr,no\n').answers).toStrictEqual([{ word: 'llyfr', verdict: 'no' }]);
    expect(read('word,answer,note\nllyfr,no,\n').answers).toStrictEqual([{ word: 'llyfr', verdict: 'no', note: null }]);
    // Some programs leave out empty cells at the end of a row.
    expect(read('word,answer,correction,note\nllyfr,no\n').answers).toStrictEqual([{ word: 'llyfr', verdict: 'no', fix: null, note: null }]);
  });

  it('understands what spreadsheets make of it', () => {
    const wanted = [{ word: 'llyfr', verdict: 'yes', fix: null }, { word: 'ysgol', verdict: 'no', fix: 'ysgolion' }];
    const rows = [['word', 'answer', 'correction'], ['llyfr', 'yes', ''], ['ysgol', 'no', 'ysgolion']];
    const table = (between: string, end: string): string => rows.map((cells) => cells.join(between) + end).join('');
    for (const between of [',', ';', '\t']) for (const end of ['\n', '\r\n', '\r']) expect(read(table(between, end)).answers).toEqual(wanted);
    expect(read(table(',', '\n').trimEnd()).answers).toEqual(wanted);
    const utf16 = Buffer.from(`\ufeff${table('\t', '\r\n')}`, 'utf16le');
    expect(read(utf16).answers).toEqual(wanted);
    expect(read(utf16.swap16()).answers).toEqual(wanted);
    expect(read('Answer,WORD\nYES,llyfr\n').answers).toEqual([{ word: 'llyfr', verdict: 'yes' }]);
  });

  it('knows several ways to answer', () => {
    const answers = ['y', 'YES', 'TRUE', 'n', 'No', 'l', 'later', 'open'].map((answer) => read(`word,answer\nllyfr,${answer}\n`).answers[0]!.verdict);
    expect(answers).toEqual(['yes', 'yes', 'yes', 'no', 'no', 'later', 'later', 'open']);
    expect(read('word,answer,correction\nllyfr,,llyfrau\n').answers).toEqual([{ word: 'llyfr', verdict: 'no', fix: 'llyfrau' }]);
  });

  it('names lines it cannot use, and uses the others', () => {
    const { answers, problems } = read('word,answer,correction,note\n"a\nb",yes,,\nllyfr,perhaps,,\n,yes,,\nllyfr,yes,llyfrau,\nllyfr,no,llyfr,\nllyfr,no,two words,\nysgol,yes,,\n');
    expect(answers).toEqual([{ word: 'ysgol', verdict: 'yes', fix: null, note: null }]);
    expect(problems.map(({ line }) => line)).toEqual([2, 4, 5, 6, 7, 8]);
    expect(problems.map(({ text }) => text).join('\n')).toMatch(/not one word[^]*"perhaps"[^]*no word[^]*goes with no[^]*the word itself[^]*two words/);
  });

  it('writes words the way the project does', () => {
    expect(read('word,answer\nma’r,yes\n').answers).toEqual([{ word: 'ma\'r', verdict: 'yes' }]);
    expect(read('word,answer\ncafe\u0301,yes\n').answers).toEqual([{ word: 'caf\u00e9', verdict: 'yes' }]);
    expect(read('word,answer\nԼեզո՞ւն,yes\n', defaultLanguage('hy')).answers).toEqual([{ word: 'Լեզուն', verdict: 'yes' }]);
  });

  it('refuses other tables and old encodings, and says what to do', () => {
    expect(() => read('a,b\n1,2\n')).toThrow('its first line has to name the columns');
    expect(() => read('')).toThrow('is not a review list');
    expect(() => read(new Uint8Array([...bytes('word,answer\ncaf'), 0xe9]))).toThrow('is not saved as Unicode');
  });

  it('never lets a spreadsheet run anything, and gets every cell back', async () => {
    const start = fc.constantFrom('', '=', '+', '-', '@', '"', '\\', '\\=');
    await fc.assert(fc.property(start, fc.string({ unit: 'grapheme' }), fc.constantFrom('csv' as const, 'tsv' as const), (first, text, format) => {
      const note = (first + text).normalize('NFC');
      const table = writeSheet([row({ answer: 'yes', note })], format, false);
      const cell = table.split(/\r?\n/)[1]!.split(format === 'csv' ? ',' : '\t').slice(6).join(',').replace(/^"/, '');
      expect(cell).not.toMatch(/^[=+@-]/);
      const cleaned = note.replace(/[\p{Cc}\u2028\u2029]+/gu, ' ').trim();
      expect(read(table).answers).toEqual([{ word: 'llyfr', verdict: 'yes', fix: null, note: cleaned || null }]);
    }));
  });
});
