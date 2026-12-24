import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import type { CleanSettings } from '../../src/types.ts';
import { defaultLanguage, lineKey, normalizeText, normalizeTexts } from '../../src/text/index.ts';
import { plainCleaning } from './helpers.ts';

const en = defaultLanguage('en');
const clean = (raw: string, settings: Partial<CleanSettings> = {}, tag = 'en') =>
  normalizeText(raw, defaultLanguage(tag), { ...plainCleaning, ...settings }, 's');

describe('characters', () => {
  test('accents are composed and put in order', () => {
    expect(clean('e\u0301 o\u0301\u0323')).toBe('é ọ́');
  });

  test('all line ends become \\n', () => {
    expect(clean('a\r\nb\rc\u2028d\fe')).toBe('a\nb\nc\nd\ne');
  });

  test('invisible characters go, joiners stay', () => {
    expect(clean('\ufeffso\u00adft w\u200bo\u2060rd می\u200cروم ക്\u200d')).toBe('soft word می\u200cروم ക്\u200d');
  });

  test('zero-width spaces stay where they are the only word boundary', () => {
    expect(clean('ខ្មែរ\u200bភាសា', {}, 'km')).toBe('ខ្មែរ\u200bភាសា');
  });
});

describe('words split at the end of a line', () => {
  test('are put together when the whole word occurs elsewhere, and the lines stay in number', () => {
    expect(clean('An exam-\nple, and more.\nNo example here.')).toBe('An example,\nand more.\nNo example here.');
    expect(clean('ԲԱ-\nՐԵՎ\nբարև, օրի֊\n  նակ բարեվ օրինակ', {}, 'hy')).toBe('ԲԱՐԵՎ\n\nբարև, օրինակ\nբարեվ օրինակ');
  });

  test('stay apart when nobody knows the whole word', () => {
    expect(clean('An exam-\nple of this.')).toBe('An exam-\nple of this.');
  });

  test('keep a hyphen that belongs to the word', () => {
    expect(clean('It is well-\nknown. A well-known fact.')).toBe('It is well-known.\nA well-known fact.');
  });

  test('the whole word may stand in another source', () => {
    const texts = [{ id: 'a', text: 'moun¬\ntain' }, { id: 'b', text: 'Mountain' }];
    expect(normalizeTexts(texts, en, plainCleaning)).toEqual(['mountain\n', 'Mountain']);
  });

  test('a soft hyphen at the end of a line needs no proof', () => {
    expect(clean('exam\u00ad\nple text')).toBe('example\ntext');
  });
});

describe('replacements', () => {
  test('are applied in order', () => {
    const replacements = [{ from: 'ñ', to: 'ŋ' }, { from: '~', to: 'ñ' }];
    expect(clean('ña ~a', { replacements })).toBe('ŋa ña');
  });

  test('do not grow what is already right', () => {
    expect(clean('n ng', { replacements: [{ from: 'n', to: 'ng' }] })).toBe('ng ng');
  });

  test('take $ and accents literally', () => {
    expect(clean('a$b é', { replacements: [{ from: '$', to: '$&$1' }, { from: 'e\u0301', to: 'è' }] })).toBe('a$&$1b è');
  });

  test('that would fill the memory are refused', () => {
    const bomb = Array.from({ length: 60 }, (_, i) => (i % 2 ? { from: 'b', to: 'aa' } : { from: 'a', to: 'bb' }));
    expect(() => clean('a'.repeat(1000), { replacements: bomb })).toThrow(/many times longer/);
    expect(() => clean('a'.repeat(1000), { replacements: [{ from: 'a', to: 'x'.repeat(100_000) }] })).toThrow(/Replacing "a"/);
  });
});

describe('lines', () => {
  test('excluded lines become empty; numbers count from 1 and belong to the source', () => {
    const texts = [{ id: 'x', text: 'one\ntwo\nthree' }, { id: 'y:2', text: 'one\ntwo' }];
    const settings = { ...plainCleaning, excludedLines: [lineKey('x', 2), lineKey('y:2', 1)] };
    expect(normalizeTexts(texts, en, settings)).toEqual(['one\n\nthree', '\ntwo']);
  });

  test('line numbers are not moved by a replacement that removes line breaks', () => {
    const settings = { replacements: [{ from: '=\n', to: '' }], excludedLines: [lineKey('s', 3)] };
    expect(clean('a=\nb\nout\nc', settings)).toBe('ab\n\nc');
  });

  const header = 'The old village book';
  test('a line that occurs 3 times in the project is kept once', () => {
    const texts = [
      { id: 'a', text: `${header} 1\nfoo\n${header}  2` },
      { id: 'b', text: `bar\n ${header} 3` },
    ];
    expect(normalizeTexts(texts, en, { ...plainCleaning, dedupeLines: true })).toEqual([`${header} 1\nfoo\n`, 'bar\n']);
    expect(normalizeTexts(texts, en, plainCleaning)[1]).toBe(`bar\n ${header} 3`);
  });

  test('two copies, or lines of two words, are left alone', () => {
    const text = `${header}\n${header}\nOh yes\nOh yes\nOh yes`;
    expect(clean(text, { dedupeLines: true })).toBe(text);
  });
});

test('cleaning twice is the same as cleaning once, and no line is lost', async () => {
  const piece = fc.constantFrom(
    'ex', 'am', 'exam', 'ple', 'example', 'Example', '-', '- ', '¬', '\u00ad', '\n', '\n', '\n\n', '\r\n', ' ', ' ', '.', ',', "'",
    'e\u0301', '\u0323', '\u200b', '\u200c', 'the old village\n', 'the old village 7\n', 'ա', '՞', '֊', 'ng', 'n', '1',
  );
  const settings = fc.record({
    dedupeLines: fc.boolean(),
    fixMixedScripts: fc.boolean(),
    replacements: fc.constantFrom<CleanSettings['replacements'][]>(
      [],
      [{ from: 'n', to: 'ng' }],
      [{ from: 'ple', to: 'mple' }, { from: '’', to: "'" }],
    ),
    excludedLines: fc.subarray(['s:1', 's:2', 's:5']),
  });
  await fc.assert(
    fc.property(fc.array(piece, { maxLength: 40 }), settings, (parts, options) => {
      const raw = parts.join('');
      const once = normalizeText(raw, en, options, 's');
      expect(normalizeText(once, en, options, 's')).toBe(once);
      expect(once.split('\n').length).toBe(raw.replace(/\r\n/g, '\n').split('\n').length);
    }),
    { numRuns: 3000 },
  );
});
