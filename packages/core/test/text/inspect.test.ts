import { describe, expect, test } from 'vitest';
import type { LanguageSettings } from '../../src/types.ts';
import { buildLexicon, defaultLanguage, inspectCharacters, lettersOf } from '../../src/text/index.ts';
import { projectOf } from './helpers.ts';

function inspect(text: string, language: LanguageSettings | string = 'en') {
  const settings = typeof language === 'string' ? defaultLanguage(language) : language;
  const infos = inspectCharacters(buildLexicon(projectOf([text], { language: settings })), settings);
  return { infos, find: (char: string) => infos.find((info) => info.char === char) };
}

test('letters are counted in running text and in distinct words, most frequent first', () => {
  const { infos } = inspect('Bab bab a');
  expect(infos).toEqual([
    { char: 'b', count: 4, script: 'Latn', words: 1, examples: ['bab'] },
    { char: 'a', count: 3, script: 'Latn', words: 2, examples: ['bab', 'a'] },
  ]);
});

test('accents stay on their letter, signs of a script stand alone', () => {
  expect(inspect('kọ́ ẹ̀', 'yo').infos.map((info) => info.char)).toEqual(['k', 'ẹ̀', 'ọ́'].map((char) => char.normalize('NFC')));
  expect(inspect('कि', 'hi').infos.map((info) => info.char)).toEqual(['क', 'ि']);
});

test('a word is cut into the characters that are listed', () => {
  const word = 'kọ́ ẹ̀jẹ̀'.normalize('NFC').split(' ')[1]!;
  expect(lettersOf(word)).toEqual(['ẹ̀', 'j', 'ẹ̀'].map((char) => char.normalize('NFC')));
  expect(lettersOf('कि')).toEqual(['क', 'ि']);
  expect(lettersOf('')).toEqual([]);
});

describe('what looks odd', () => {
  test('a look-alike letter inside a word, with what it was meant to be', () => {
    const { find } = inspect('мама мaма ёлка ëлка Windows', 'ru');
    expect(find('a')).toMatchObject({ issue: 'look-alike', meant: 'а', script: 'Latn', words: 1, examples: ['мaма'] });
    expect(find('ë')).toMatchObject({ issue: 'look-alike', meant: 'ё' });
    expect(find('w')).toMatchObject({ issue: 'other-script' });
    expect(find('w')).not.toHaveProperty('meant');
    expect(find('а')).not.toHaveProperty('issue');
  });

  test('nothing about a letter that somebody confirmed', () => {
    const language = { ...defaultLanguage('ru'), knownLetters: ['w', 'ë'] };
    const { find } = inspect('мама мaма ëлка Windows', language);
    expect(find('w')).not.toHaveProperty('issue');
    expect(find('ë')).not.toHaveProperty('issue');
    expect(find('w')).toMatchObject({ count: 2, examples: ['Windows'] });
    expect(find('d')).toMatchObject({ issue: 'other-script' });
  });

  test('an ordinary letter of a foreign word is not a look-alike', () => {
    expect(inspect('дом слово поток Google', 'ru').find('o')).toMatchObject({ issue: 'other-script' });
  });

  test('printed ligatures left over from a PDF', () => {
    expect(inspect('the \ufb01rst fire').find('\ufb01')).toMatchObject({ issue: 'look-alike', meant: 'fi' });
    expect(inspect('ﻛﺘﺎب', 'ar').find('ﻛ')).toMatchObject({ issue: 'look-alike', meant: 'ك' });
  });

  test('apostrophes are listed as they were typed', () => {
    const { find } = inspect("don't can’t won’t it’s", 'en');
    expect(find("'")).toMatchObject({ count: 1, words: 1, examples: ["don't"] });
    expect(find("'")).not.toHaveProperty('issue');
    expect(find('’')).toMatchObject({ count: 3, issue: 'apostrophe-variant', meant: "'" });
  });

  test('without a chosen apostrophe the most frequent one is the usual one', () => {
    const language = { ...defaultLanguage('en'), apostrophe: null };
    const { find } = inspect("don't can’t won’t", language);
    expect(find('’')).not.toHaveProperty('issue');
    expect(find("'")).not.toHaveProperty('issue'); // It is one of the word characters.
    expect(inspect('can’t won’t don`t', language).find('`')).toMatchObject({ issue: 'apostrophe-variant', meant: '’' });
  });

  test('quotation marks are not apostrophes', () => {
    expect(inspect("‘Yes’ 'no'").infos.map((info) => info.char).sort()).toEqual(['e', 'n', 'o', 's', 'y']);
  });

  test('a digit between letters, which may be a letter in disguise', () => {
    const { find } = inspect('к1ант к1ант д1а 1990', 'ce');
    expect(find('1')).toEqual({
      char: '1', count: 3, script: 'Zyyy', words: 2, examples: ['к1ант', 'д1а'], issue: 'digit', meant: 'Ӏ',
    });
    expect(inspect('s7e').find('7')).not.toHaveProperty('meant');
  });

  test('stand-ins for palochka', () => {
    const { find } = inspect('щІыпІэ хlума', 'kbd');
    expect(find('і')).toMatchObject({ issue: 'look-alike', meant: 'Ӏ', count: 2 });
    expect(find('l')).toMatchObject({ issue: 'look-alike', meant: 'Ӏ' });
  });

  test('symbols between letters, but not missing spaces or addresses', () => {
    const { infos, find } = inspect('col·legi ha:l a,b c/d e.f g–h i(j) me@example.org x=y http://a·b.c');
    expect(find('·')).toMatchObject({ count: 1, issue: 'symbol', examples: ['col·legi'] });
    expect(infos.filter((info) => info.issue !== undefined).map((info) => info.char).sort()).toEqual([':', '=', '·']);
  });

  test('rare letters, once there is enough to compare with', () => {
    const syllables = ['ba', 'de', 'fi', 'go', 'ku', 'ma', 'ne'];
    const many = syllables.flatMap((a) => syllables.flatMap((b) => syllables.map((c) => a + b + c))).join(' ');
    expect(inspect(`${many} ĝi`).find('ĝ')).toMatchObject({ issue: 'rare', words: 1 });
    expect(inspect(`${many} ĝi`).infos.filter((info) => info.issue === 'rare')).toHaveLength(1);
    expect(inspect('ba de ĝi').find('ĝ')).not.toHaveProperty('issue');
  });
});
