import { writingFit } from '@spellseed/core';
import { describe, expect, it } from 'vitest';
import data from '../src/data/languages.json';
import udhr from '../src/data/udhr.json';
import { splitWords } from '../src/screens/front/split-words.ts';
import { fold, languageOf, localizedList, readTag, scriptOf, searchLanguages, settingsFor, tagForName, withScript } from '../src/screens/new/languages.ts';
import { fileName } from '../src/state/files.ts';

const rows = data.names as [string, string, string?][];
const english = localizedList(rows, 'en');
const find = (query: string, entries = english) => searchLanguages(entries, query).map(({ tag }) => tag);

describe('language search', () => {
  it('finds a language by English name, own name, or code', () => {
    expect(find('Wolof')[0]).toBe('wo');
    expect(find('kiswahili')[0]).toBe('sw');
    expect(find('ئۇيغۇرچە')[0]).toBe('ug');
    expect(find('lad')).toContain('lad');
    expect(find('sah')).toContain('sah');
    expect(find('runasimi')).toEqual(['qu', 'quz']);
  });

  it('does not mind accents, capitals, dots or apostrophes', () => {
    expect(find('yoruba')[0]).toBe('yo');
    expect(find('YORÙBÁ')[0]).toBe('yo');
    expect(find('Guaraní')[0]).toBe('gn');
    // A capital İ becomes an i with a dot above in lower case.
    expect(fold('TÜRKÇE İ')).toBe('turkce i');
    expect(fold('Hawaiʻi')).toBe('hawaii');
  });

  it('has every language once', () => {
    expect(new Set(rows.map(([tag]) => tag)).size).toBe(rows.length);
    for (const tag of ['ha', 'ca', 'ae', 'quz', 'lad', 'zgh']) expect(rows.filter(([own]) => own === tag), tag).toHaveLength(1);
    for (const tag of ['hau', 'cat', 'ave', 'mis', 'und']) expect(rows.some(([own]) => own === tag), tag).toBe(false);
  });

  it('puts the exact name before longer ones', () => {
    const found = searchLanguages(english, 'quechua');
    expect(found[0]!.name).toBe('Quechua');
    expect(found.length).toBeGreaterThan(5);
  });

  it('finds nothing for nothing, and stays short for one letter', () => {
    expect(find('  ')).toEqual([]);
    expect(find("'")).toEqual([]);
    expect(find('a')).toHaveLength(40);
  });

  it('searches in the language of the interface as well', () => {
    const spanish = localizedList(rows, 'es');
    expect(spanish.find(({ tag }) => tag === 'de')).toMatchObject({ name: 'alemán', englishName: 'German' });
    expect(find('aleman', spanish)[0]).toBe('de');
    expect(find('german', spanish)).toContain('de');
  });
});

describe('language codes', () => {
  it('tidies up what people type', () => {
    expect(readTag('AZ_arab')).toBe('az-Arab');
    expect(readTag(' quz ')).toBe('quz');
    expect(readTag('UZ-cyrl-uz')).toBe('uz-Cyrl-UZ');
    expect(readTag('MIS-x-Nuusavi')).toBe('mis-x-nuusavi');
    for (const wrong of ['', 'q', 'quechua', 'en_', 'a1', 'öm', '-x-foo']) expect(readTag(wrong), wrong).toBeNull();
  });

  it('keeps a language apart from the group it belongs to', () => {
    // Browsers take Cusco Quechua for Quechua. Its dictionary must not replace the one for all of them.
    expect(settingsFor(readTag('quz')!)).toMatchObject({ tag: 'quz', direction: 'ltr' });
    expect(languageOf('quz-Latn-PE')).toBe('quz');
  });

  it('puts in a script', () => {
    expect(withScript('quz', 'Arab')).toBe('quz-Arab');
    expect(withScript('lad-Hebr', 'Latn')).toBe('lad-Latn');
    expect(withScript('mis-x-nuusavi', 'Cyrl')).toBe('mis-Cyrl-x-nuusavi');
    expect(withScript('uz-UZ', 'Arab')).toBe('uz-Arab-UZ');
  });

  it('makes a code for a language that has none, and one core understands', () => {
    expect(tagForName('Ñuu Savi')).toBe('mis-x-nuusavi');
    expect(tagForName('ԼեզուՆ')).toBe('mis');
    expect(readTag(tagForName('Talori'))).toBe('mis-x-talori');
    expect(settingsFor('mis-x-talori')).toMatchObject({ tag: 'mis-x-talori', direction: 'ltr', casing: 'default' });
    expect(settingsFor('mis-Arab-x-talori')).toMatchObject({ tag: 'mis-Arab-x-talori', direction: 'rtl', casing: 'none' });
    expect(settingsFor('az')).toMatchObject({ tag: 'az', casing: 'turkic' });
  });

  it('knows the usual script, also for a code nobody knows', () => {
    expect([scriptOf('ug'), scriptOf('sah'), scriptOf('az-Arab'), scriptOf('xyz')]).toEqual(['Arab', 'Cyrl', 'Arab', 'Latn']);
  });

  it('can offer every language of the list to core', () => {
    const failed = rows.map(([tag]) => tag).filter((tag) => {
      try {
        return settingsFor(tag).tag !== tag || !writingFit(tag);
      } catch {
        return true;
      }
    });
    expect(failed).toEqual([]);
  });
});

describe('sample texts', () => {
  it('fall into words and come together again', () => {
    for (const { tag, text } of udhr.texts) {
      const pieces = splitWords(text);
      expect(pieces.map((piece) => piece.text).join(''), tag).toBe(text);
      expect(pieces.filter((piece) => piece.isWord).length, tag).toBeGreaterThan(15);
      // No word is cut at an accent, and no punctuation is taken for one.
      for (const piece of pieces) if (!piece.isWord) expect(piece.text, tag).not.toMatch(/[\p{L}\p{M}]/u);
    }
  });

  it('keep apostrophes and hyphens inside words only', () => {
    expect(splitWords("n'ilé – ẹ̀rí‐ọkàn, «yí»").filter((piece) => piece.isWord).map((piece) => piece.text)).toEqual(["n'ilé", 'ẹ̀rí‐ọkàn', 'yí']);
  });
});

describe('fileName', () => {
  it('keeps the letters of the language and drops what systems refuse', () => {
    expect(fileName('Ìwé Ọ̀rọ̀: a/b\\c?', '.spellseed')).toBe('Ìwé-Ọ̀rọ̀-a-b-c.spellseed'.normalize('NFC'));
    expect(fileName('../../etc', '.zip')).toBe('etc.zip');
    expect(fileName(' \u202e<>. ', '.zip')).toBe('spellseed.zip');
    expect(fileName('𞤀'.repeat(100), '')).toBe('𞤀'.repeat(60));
  });
});
