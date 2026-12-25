import { describe, expect, test } from 'vitest';
import { compareWords } from '../../src/util.ts';
import { buildLexicon, defaultLanguage, tokenize } from '../../src/text/index.ts';
import type { Lexicon, WordEntry } from '../../src/types.ts';
import { projectOf } from './helpers.ts';

const entryOf = (lexicon: Lexicon, key: string): WordEntry => lexicon.entries[lexicon.byKey.get(key)!]!;
const spellingOf = (text: string, key: string, tag = 'en') => {
  const { word, caseGuess } = entryOf(buildLexicon(projectOf([text], { language: defaultLanguage(tag) })), key);
  return { word, caseGuess };
};

test('counts every form of a word', () => {
  const lexicon = buildLexicon(projectOf(['Water is water. WATER! The Water wAter.']));
  expect(entryOf(lexicon, 'water')).toEqual({
    id: 0, word: 'water', key: 'water', count: 5, lower: 1, title: 2, upper: 1, mixed: 1, titleMid: 1, caseGuess: false,
    sources: [0],
    samples: [{ source: 0, start: 0, end: 5 }, { source: 0, start: 9, end: 14 }, { source: 0, start: 16, end: 21 }],
  });
  expect(lexicon.entries.map((entry) => entry.key)).toEqual(['water', 'is', 'the']);
  expect([...lexicon.tokens]).toEqual([0, 1, 0, 0, 2, 0, 0]);
  expect(lexicon.totalTokens).toBe(7);
});

describe('the dictionary spelling', () => {
  test.each([
    ['lower case if it was ever seen so', 'I saw Rose. The Rose and a rose', 'rose', 'rose', false],
    ['Title case from the middle of a sentence', 'Budapest! In Budapest', 'budapest', 'Budapest', false],
    ['a guess when a capital says nothing', 'Budapest is.\nBudapest was', 'budapest', 'budapest', true],
    ['a guess when all is in capitals', 'the NATO', 'nato', 'nato', true],
    ['mixed case if that is all there is', 'an iPhone, iPhone, IPHONE', 'iphone', 'iPhone', false],
    ['the more frequent of mixed and Title', 'an iPhone, iPhone, Iphone', 'iphone', 'iPhone', false],
    ['Title when mixed is the exception', 'at McDonald, at Mcdonald, at Mcdonald', 'mcdonald', 'Mcdonald', false],
    ['a small first letter if it was ever seen, whatever capitals are inside', 'IsiZulu sihle. IsiZulu sithandwa. Ngifunda isiZulu', 'isizulu', 'isiZulu', false],
    ['the same behind an article', "L'Assemblea vota. L'Assemblea decideix. A l'Assemblea", "l'assemblea", "l'Assemblea", false],
    ['both capitalisations of a word together against another', 'IsiZulu. isiZulu. isiZUlu isiZUlu, IsiZulu', 'isizulu', 'isiZulu', false],
    ['a capital in front and inside when nothing else was seen', 'the McDonald, McDonald', 'mcdonald', 'McDonald', false],
    ['capitals inside if they are in most places, whatever slip was made once', 'ngifunda isiZulu, isiZulu, isizulu', 'isizulu', 'isiZulu', false],
    ['small letters if they are as many', 'ngifunda isiZulu, isizulu', 'isizulu', 'isizulu', false],
    ['small letters if they are as many together with Title', 'IsiZulu, isiZulu, isizulu. Isizulu', 'isizulu', 'isizulu', false],
    ['small letters in Dutch, which begins a sentence like that', 'IJs is koud. IJs smelt. Ik eet graag ijs', 'ijs', 'ijs', false],
    ['the two capitals of Dutch when nothing else was seen', 'het IJsselmeer', 'ijsselmeer', 'IJsselmeer', false],
    ['the two capitals of a Dutch name that somebody wrote in small letters once', 'naar IJsland. Naar IJsland en naar ijsland', 'ijsland', 'IJsland', false],
    ['one letter in the middle', 'so I said', 'i', 'I', false],
    ['with an apostrophe in front', 'the ʻOhana', "'ohana", "'Ohana", false],
  ])('%s', (_, text, key, word, caseGuess) => expect(spellingOf(text, key)).toEqual({ word, caseGuess }));

  test('Turkish pairs i with İ and ı with I', () => {
    const lexicon = buildLexicon(projectOf(['İyi ışık. IŞIK iyi. Iğdır İSTANBUL, da İstanbul'], { language: defaultLanguage('tr') }));
    expect(lexicon.entries.map((entry) => entry.word)).toEqual(['iyi', 'ışık', 'ığdır', 'İstanbul', 'da']);
    expect(entryOf(lexicon, 'ışık')).toMatchObject({ lower: 1, upper: 1 });
  });

  test('scripts without capitals never guess', () => {
    expect(spellingOf('ენა', 'ენა', 'ka')).toEqual({ word: 'ენა', caseGuess: false });
    expect(spellingOf('ᏣᎳᎩ', 'ᏣᎳᎩ', 'chr')).toEqual({ word: 'ᏣᎳᎩ', caseGuess: false });
  });

  test('Greek final sigma, Adlam capitals', () => {
    expect(spellingOf('Ο ΛΟΓΟΣ ', 'λόγος'.normalize('NFD').replace('\u0301', ''), 'el')).toEqual({ word: 'λογος', caseGuess: true });
    expect(spellingOf('𞤆𞤵𞤤𞤢𞤪', '𞤨𞤵𞤤𞤢𞤪', 'ff-Adlm')).toEqual({ word: '𞤨𞤵𞤤𞤢𞤪', caseGuess: true });
  });

  test('a capital that has no composed form finds its small letter', () => {
    const lexicon = buildLexicon(projectOf(['J\u030cana \u01f0ana']));
    expect(lexicon.entries).toHaveLength(1);
    expect(lexicon.entries[0]).toMatchObject({ key: '\u01f0ana', word: '\u01f0ana', title: 1, lower: 1 });
  });

  test('palochka is no capital, although Unicode says so', () => {
    const lexicon = buildLexicon(projectOf(['КӀант а кӀант а'], { language: defaultLanguage('ce') }));
    expect(lexicon.entries[0]).toMatchObject({ word: 'кӀант', key: 'кӏант', lower: 1, title: 1, mixed: 0 });
    // Also in a guess, because no text has the small one.
    expect(spellingOf('КӀант а.', 'кӏант', 'ce')).toEqual({ word: 'кӀант', caseGuess: true });
  });

  test('neither is the apostrophe of Rapa Nui, nor a letter that stays small among capitals', () => {
    const shapes = (text: string, tag: string) => {
      const [{ lower, title, upper, mixed }] = buildLexicon(projectOf([text], { language: defaultLanguage(tag) })).entries as [WordEntry];
      return { lower, title, upper, mixed };
    };
    expect(shapes('haꞌa Haꞌa HAꞌA HAꞋA', 'rap')).toEqual({ lower: 1, title: 1, upper: 2, mixed: 0 });
    expect(shapes('Լևոն ԼևՈՆ', 'hy')).toEqual({ lower: 0, title: 1, upper: 1, mixed: 0 });
    expect(shapes('straße Straße STRAßE STRAẞE', 'de')).toEqual({ lower: 1, title: 1, upper: 2, mixed: 0 });
  });
});

test('cleaning settings are applied before counting', () => {
  const project = projectOf(['слово cлово сло́во'], {
    language: defaultLanguage('ru'),
    clean: { fixMixedScripts: true, replacements: [{ from: '\u0301', to: '' }] },
  });
  expect(buildLexicon(project).entries).toMatchObject([{ word: 'слово', count: 3 }]);
});

test('samples are taken from different sources', () => {
  const lexicon = buildLexicon(projectOf(['a a a a', 'b a a', 'a']));
  expect(entryOf(lexicon, 'a')).toMatchObject({
    count: 7,
    sources: [0, 1, 2],
    samples: [{ source: 0, start: 0 }, { source: 0, start: 2 }, { source: 1, start: 2 }],
  });
});

test('blocks are about 500 words long, cover everything and never cross a source', () => {
  const words = (n: number) => Array.from({ length: n }, () => 'a').join(' ');
  const lexicon = buildLexicon(projectOf([words(1300), '', words(20), words(500)]));
  expect(lexicon.blocks).toEqual([
    { source: 0, start: 0, end: 433 },
    { source: 0, start: 433, end: 866 },
    { source: 0, start: 866, end: 1300 },
    { source: 2, start: 1300, end: 1320 },
    { source: 3, start: 1320, end: 1820 },
  ]);
  expect(lexicon.sources.map((source) => source.tokens)).toEqual([1300, 0, 20, 500]);
});

test('sources keep the cleaned text that samples point into', () => {
  const lexicon = buildLexicon(projectOf(['x\r\ne\u0301te\u0301']));
  const { source, start, end } = entryOf(lexicon, 'été').samples[0]!;
  expect(lexicon.sources[source]!.text.slice(start, end)).toBe('été');
});

describe('without texts', () => {
  const sharedCounts = new Map([['water', 12], ['Budapest', 3], ['iPhone', 2]]);

  test('entries come from the shared counts, whatever their order', () => {
    const lexicon = buildLexicon(projectOf([undefined], { sharedCounts }));
    expect(lexicon.entries.map(({ word, count, caseGuess }) => ({ word, count, caseGuess }))).toEqual([
      { word: 'Budapest', count: 3, caseGuess: false },
      { word: 'iPhone', count: 2, caseGuess: false },
      { word: 'water', count: 12, caseGuess: false },
    ]);
    expect(lexicon.tokens).toHaveLength(0);
    expect(lexicon).toMatchObject({ blocks: [], totalTokens: 17, sources: [{ text: '', tokens: 7 }] });
    const reversed = new Map([...sharedCounts].reverse());
    expect(buildLexicon(projectOf([undefined], { sharedCounts: reversed })).entries).toEqual(lexicon.entries);
  });

  test('texts that are there are not counted twice', () => {
    const lexicon = buildLexicon(projectOf(['water, water, milk', undefined], { sharedCounts }));
    expect(entryOf(lexicon, 'water').count).toBe(12);
    expect(entryOf(lexicon, 'milk').count).toBe(1);
    expect(lexicon.tokens).toHaveLength(3);
  });

  test('shared counts are ignored when all texts are there', () => {
    expect(buildLexicon(projectOf(['milk'], { sharedCounts })).entries).toHaveLength(1);
  });

  test('nonsense counts from a file do no harm', () => {
    const counts = new Map([['a', NaN], ['b', -5], ['c', 1.9]]);
    expect(buildLexicon(projectOf([undefined], { sharedCounts: counts })).totalTokens).toBe(1);
  });

  test('an empty project gives an empty lexicon', () => {
    expect(buildLexicon(projectOf([]))).toMatchObject({ entries: [], blocks: [], sources: [], totalTokens: 0 });
  });
});

test('the lexicon says the same as counting the tokens one by one', () => {
  const texts = [
    "Kvölda tekur, sest er sól. Sígur þoka' á dalinn. “Kvölda” tekur KVÖLDA.\nTekur þoka’ á Dalinn!",
    'Þoka á dal. Ég fer í Dalinn, þoka. https://sól.is er ekki orð.',
  ];
  const language = { ...defaultLanguage('is'), edgeChars: "'" };
  const lexicon = buildLexicon(projectOf(texts, { language }));
  const expected = new Map<string, number>();
  for (const text of texts) {
    for (const { word } of tokenize(text, language)) {
      const key = word.toLowerCase();
      expected.set(key, (expected.get(key) ?? 0) + 1);
    }
  }
  const sorted = (pairs: Iterable<[string, number]>) => [...pairs].sort(([a], [b]) => compareWords(a, b));
  expect(sorted(lexicon.entries.map(({ key, count }): [string, number] => [key, count]))).toEqual(sorted(expected));
  expect(expected.get("þoka'")).toBe(2);
  expect(expected.has('sól')).toBe(true);
});
