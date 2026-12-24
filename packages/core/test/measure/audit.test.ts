import { describe, expect, test } from 'vitest';
import { auditText } from '../../src/measure/index.ts';
import { language } from '../review/helpers.ts';

const only = (...words: string[]) => (word: string) => words.includes(word);

describe('auditText', () => {
  test('counts running and different words, and lists what is underlined', () => {
    const report = auditText(only('ev', 'su', 'Ev'), 'Ev su ev. Yol ev su yol taş ev su!', language())!;
    expect(report.textWords).toBe(10);
    expect(report.distinctWords).toBe(4);
    // Two words per stretch: Ev su | ev Yol | ev su | yol taş | ev su
    expect(report.running).toEqual({ value: 0.7, low: 0, high: 1 });
    expect(report.distinct.value).toBe(0.5);
    expect(report.falseAlarmsPerPage).toBe(75);
    expect(report.unknown).toEqual([{ word: 'Yol', count: 1 }, { word: 'taş', count: 1 }, { word: 'yol', count: 1 }]);
    expect(report.grade).toBe('not-enough-text');
  });

  test('asks about words as the language spells them', () => {
    const arabic = language({ tag: 'ar', direction: 'rtl', casing: 'none', ignoreChars: '\u064b\u064c\u064e\u0650', wordChars: '' });
    expect(auditText(only('كتاب', 'كبير'), 'كِتَابٌ كبير', arabic)?.running.value).toBe(1);
    const turkish = language({ tag: 'tr', casing: 'turkic', wordChars: '’', apostrophe: '’' });
    expect(auditText(only('İzmir’de', 'IŞIK'), "İzmir'de IŞIK", turkish)?.running.value).toBe(1);
  });

  test('grades a long enough text', () => {
    const words = ['kitap', 'masa', 'kalem', 'defter', 'silgi', 'cetvel', 'tahta', 'okul', 'sinif', 'zil'];
    const text = Array.from({ length: 5000 }, (_, i) => words[i % 10]).join(' ');
    expect(auditText(only(...words), text, language())).toMatchObject({ grade: 'strong', typosCaught: 1, falseAlarmsPerPage: 0, unknown: [] });
    expect(auditText(() => true, text, language())).toMatchObject({ grade: 'draft', typosCaught: 0 });
    expect(auditText(only(...words.slice(1)), text, language())).toMatchObject({ grade: 'usable', running: { value: 0.9 } });
  });

  test('text without words', () => {
    expect(auditText(() => true, '12 + 34 = ?', language())).toBeNull();
    expect(auditText(() => true, '', language())).toBeNull();
  });
});
