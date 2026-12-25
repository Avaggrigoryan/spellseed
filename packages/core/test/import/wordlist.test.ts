import { describe, expect, test } from 'vitest';
import { importWordList } from '../../src/import/index.ts';

const read = (name: string, text: string) => importWordList(name, new TextEncoder().encode(text));

test('one word per line, each once, in the order of the file', () => {
  expect(read('words.txt', '\ufeffõun\r\nmaja\n\nõun\nMaja\n')).toEqual({
    title: 'words', words: [{ word: 'õun' }, { word: 'maja' }, { word: 'Maja' }], encoding: 'utf-8', warnings: [],
    skipped: 0, needsEncoding: false, previews: [],
  });
});

test.each([
  ['tab', 'maja\t12\nõun\t3'], ['comma', 'maja,12\nõun, 3'], ['semicolon', 'maja;12\nõun;3'], ['uniq -c', '     12 maja\n      3 õun'],
  ['tab with a heading', 'word\tcount\nmaja\t12\nõun\t3'],
])('counts after or before the word: %s', (_, text) => {
  expect(read('a.txt', text).words).toEqual([{ word: 'maja', count: 12 }, { word: 'õun', count: 3 }]);
});

test('a second column that is no count is a comment, and the first line is then a word too', () => {
  expect(read('a.tsv', 'maja\thouse\nõun\tapple').words).toEqual([{ word: 'maja' }, { word: 'õun' }]);
});

test('counts of the same word are added up, also when its accents are typed in another way', () => {
  expect(read('a.txt', 'é\t2\ne\u0301\t3\nso\u00adft\t1').words).toEqual([{ word: 'é', count: 5 }, { word: 'soft', count: 1 }]);
});

test('lines that hold no single word are left out and counted', () => {
  expect(read('a.txt', 'maja\nsuur maja\n1984\n--')).toMatchObject({
    words: [{ word: 'maja' }],
    skipped: 3,
    warnings: ['3 lines were left out: no letters, or more than one word.'],
  });
  expect(read('a.txt', '').warnings).toEqual(['There are no words in this file.']);
});

describe('Hunspell .dic', () => {
  const dic = '5\nmaja/AB po:noun\nkm\\/h/C\nõun\tst:õun\n# comment\n\ttab comment\nvesi  po:noun is:x\n';

  test('gives its words without flags and fields', () => {
    expect(read('et_EE.dic', dic)).toMatchObject({
      title: 'et_EE',
      words: [{ word: 'maja' }, { word: 'km/h' }, { word: 'õun' }, { word: 'vesi' }],
      warnings: ['Only the words themselves were read. The endings this dictionary knows are kept in its .aff file.'],
    });
  });

  test('is recognised by its first line under any name, and may lack it', () => {
    expect(read('list.txt', dic).words).toHaveLength(4);
    expect(read('a.dic', 'maja\nõun')).toMatchObject({ words: [{ word: 'maja' }, { word: 'õun' }], warnings: [] });
  });
});

test('a list in an older encoding asks which one', () => {
  const bytes = Uint8Array.from([0xe6, 0xe8, 0xeb, 0xe8, 0x0a, 0xe1, 0xfb, 0xeb, 0xe8]);
  expect(importWordList('a.txt', bytes)).toMatchObject({ needsEncoding: true, words: [] });
  expect(importWordList('a.txt', bytes, { encoding: 'windows-1251' }).words).toEqual([{ word: 'жили' }, { word: 'были' }]);
});

test('hostile lists take no longer than their length allows', () => {
  const started = performance.now();
  for (const piece of [' ', '\t', 'a,', '1 ', '/', '\\/', ' po:']) {
    for (const name of ['a.txt', 'a.dic']) read(name, `x\nx${piece.repeat(300_000)}x`);
  }
  expect(performance.now() - started).toBeLessThan(15_000);
});
