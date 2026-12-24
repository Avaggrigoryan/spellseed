import { describe, expect, test } from 'vitest';
import { repairMixedScripts, scriptOf } from '../../src/text/scripts.ts';

describe('repairMixedScripts', () => {
  test.each([
    ['Latin letters in a Cyrillic word', 'мaмa', 'Cyrl', 'мама'],
    ['with an accent', 'ёлкa ëлка', 'Cyrl', 'ёлка ёлка'],
    ['a Cyrillic letter in a Latin word', 'Googlе', 'Cyrl', 'Google'],
    ['more strays than letters in place', 'æмæ', 'Cyrl', 'ӕмӕ'],
    ['Greek letters in a Kabyle word', 'taεebbuṭ aγrum', 'Latn', 'taɛebbuṭ aɣrum'],
    ['Latin o in an Armenian word', 'oրինակ', 'Armn', 'օրինակ'],
  ])('%s', (_, text, script, expected) => {
    const repaired = text.split(' ').map((word) => repairMixedScripts(word, script, false)).join(' ');
    expect(repaired).toBe(expected);
  });

  test('a word with letters that have no double stays as it is', () => {
    expect(repairMixedScripts('Яndex', 'Cyrl', false)).toBe('Яndex');
  });

  test('a native ending on a foreign word is not a slip', () => {
    expect(repairMixedScripts('SMSка', 'Cyrl', false)).toBe('SMSка');
    expect(repairMixedScripts('Windowsот', 'Cyrl', false)).toBe('Windowsот');
  });

  test('when both ways are possible, the script of the language wins, then the one with more letters', () => {
    expect(repairMixedScripts('oо', 'Cyrl', false)).toBe('оо');
    expect(repairMixedScripts('oо', 'Latn', false)).toBe('oo');
    expect(repairMixedScripts('oоo', 'Hebr', false)).toBe('ooo');
  });

  test('Latin I and l and Ukrainian І stand for palochka in Caucasian languages', () => {
    expect(repairMixedScripts('щІыпІэ', 'Cyrl', true)).toBe('щӀыпӀэ');
    expect(repairMixedScripts('Іван', 'Cyrl', false)).toBe('Іван');
    expect(repairMixedScripts('кIант', 'Cyrl', true)).toBe('кӀант');
    expect(repairMixedScripts('хlума', 'Cyrl', true)).toBe('хӀума');
    expect(repairMixedScripts('хlума', 'Cyrl', false)).toBe('хlума');
  });

  test('accents and letters without a script are no mixture', () => {
    expect(repairMixedScripts('Hawaiʻi', 'Latn', false)).toBe('Hawaiʻi');
  });
});

test('scriptOf', () => {
  expect(['a', 'я', 'א', 'ߒ', '𞤀', 'ʻ', '\u0301', '\u094d', '-', '漢'].map(scriptOf)).toEqual([
    'Latn', 'Cyrl', 'Hebr', 'Nkoo', 'Adlm', 'Zyyy', 'Zyyy', 'Zyyy', 'Zyyy', 'Hani',
  ]);
});
