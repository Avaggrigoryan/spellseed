import { describe, expect, test } from 'vitest';
import { defaultLanguage, isLanguageTag, writingFit } from '../../src/text/index.ts';

describe('defaultLanguage', () => {
  test('a language with Latin letters', () => {
    expect(defaultLanguage('se')).toEqual({
      tag: 'se', name: 'davvisámegiella', englishName: 'Northern Sami', direction: 'ltr', wordChars: "'-", edgeChars: '',
      ignoreChars: '', apostrophe: "'", casing: 'default', splitAtHyphen: true,
    });
  });

  test.each([
    ['tr', 'turkic'], ['az', 'turkic'], ['az-Cyrl', 'default'], ['az-Arab', 'none'], ['crh-Latn', 'turkic'], ['crh', 'default'],
    ['tt', 'default'], ['tt-Latn', 'turkic'], ['kk-Latn', 'turkic'], ['gag', 'turkic'], ['hy', 'default'], ['ff-Adlm', 'default'],
    ['ka', 'none'], ['chr', 'none'], ['hi', 'none'], ['am', 'none'], ['nqo', 'none'], ['ko', 'none'],
  ])('capitals of %s: %s', (tag, casing) => expect(defaultLanguage(tag).casing).toBe(casing));

  test.each(['ar', 'fa', 'he', 'yi', 'dv', 'syr', 'nqo', 'ff-Adlm', 'ug', 'ks', 'pa-Arab', 'rhg-Rohg'])('%s runs right to left', (tag) => {
    expect(defaultLanguage(tag).direction).toBe('rtl');
  });
  test.each(['pa', 'az', 'mn-Mong', 'ff', 'xyz'])('%s runs left to right', (tag) => {
    expect(defaultLanguage(tag).direction).toBe('ltr');
  });

  test('marks to ignore', () => {
    expect(defaultLanguage('hy').ignoreChars).toBe('՛՜՞');
    expect([...defaultLanguage('ar').ignoreChars]).toHaveLength(10);
    expect(defaultLanguage('ar').ignoreChars).toContain('\u0652');
    expect(defaultLanguage('he').ignoreChars).toContain('\u05b8');
    // The maqaf is a hyphen, not a point: ignoring it would glue two words together.
    expect(defaultLanguage('he').ignoreChars).not.toContain('\u05be');
    expect(defaultLanguage('yi').ignoreChars).toBe('');
    expect(defaultLanguage('ks').ignoreChars).toBe('ـ');
  });

  test('tags are put in their usual form, and languages without a name get their tag', () => {
    expect(defaultLanguage(' AZ_latn ').tag).toBe('az-Latn');
    expect(defaultLanguage('eng').tag).toBe('en');
    expect(defaultLanguage('xyz')).toMatchObject({ tag: 'xyz', name: 'xyz', wordChars: "'-" });
    expect(defaultLanguage('lad')).toMatchObject({ name: 'Ladino', englishName: 'Ladino' });
  });

  test('keeps the code of a language that the standard would fold into a larger one', () => {
    expect(['quz', 'kmr', 'TWI', 'kmr_latn_TR'].map((tag) => defaultLanguage(tag).tag)).toEqual(['quz', 'kmr', 'twi', 'kmr-Latn-TR']);
  });

  test('accepts tags for languages without a code, which have no name to look up', () => {
    for (const tag of ['mis-x-talori', 'qaa-x-talori', 'mis']) expect(defaultLanguage(tag)).toMatchObject({ tag, name: tag });
    expect(defaultLanguage('cy-x-ysgol')).toMatchObject({ tag: 'cy-x-ysgol', englishName: 'Welsh' });
  });

  test('what is not a tag is refused in plain words', () => {
    expect(() => defaultLanguage('my language')).toThrow('"my language" is not a language tag');
    expect(() => defaultLanguage('')).toThrow(RangeError);
    expect(isLanguageTag('my language')).toBe(false);
    expect(isLanguageTag('sr-Latn')).toBe(true);
  });
});

describe('writingFit', () => {
  test.each(['th', 'lo', 'km', 'my', 'zh', 'zh-Hant', 'yue', 'ja', 'bo', 'dz'])('%s is written without spaces', (tag) => {
    expect(writingFit(tag)).toEqual({ fit: 'poor', reason: 'no-spaces' });
  });
  test.each(['ko', 'vi', 'hi', 'am', 'jv', 'xyz', 'ks', 'not a tag'])('%s has spaces', (tag) => {
    expect(writingFit(tag).fit).toBe('good');
  });
});
