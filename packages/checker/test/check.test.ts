import { describe, expect, it } from 'vitest';
import { createChecker } from '../src/index.ts';
import { acceptedOf, files } from './judges.ts';

/** `yes` must be accepted and `no` refused, by Hunspell and by the checker. */
async function decide(aff: string[], words: string[], yes: string[], no: string[]): Promise<void> {
  expect(await acceptedOf(aff, words, [...yes, ...no])).toEqual(yes);
}

describe('capitals', () => {
  it('may be added to a word in small letters, but only at the start or everywhere', () =>
    decide([], ['house'], ['house', 'House', 'HOUSE'], ['hOUSE', 'HOuse', 'houses']));

  it('are required where the list has them', () =>
    decide([], ['Paris', 'NATO', 'iPhone', 'McDonald'],
      ['Paris', 'PARIS', 'NATO', 'iPhone', 'IPHONE', 'McDonald', 'MCDONALD'],
      ['paris', 'Nato', 'nato', 'Iphone', 'IPhone', 'Mcdonald']));

  it('pair i with İ and ı with I when the language says so', async () => {
    await decide(['LANG tr_TR'], ['ılık', 'iğne', 'İstanbul'], ['Ilık', 'ILIK', 'İğne', 'İĞNE', 'İstanbul'], ['İlık', 'Iğne', 'ISTANBUL', 'istanbul']);
    await decide([], ['ilik'], ['Ilik', 'ILIK'], ['ılık']);
    // Hunspell garbles İ here, which is why compileDictionary lists such words in capitals too.
    await decide(['LANG tr_TR'], ['İstanbul'], [], ['İSTANBUL']);
    await decide(['LANG tr_TR'], ['İstanbul', 'İSTANBUL'], ['İSTANBUL'], []);
  });

  it('may leave ß small, but do not turn it into SS', () => decide([], ['groß', 'Straße'], ['Groß', 'GROß', 'STRAßE'], ['GROSS', 'STRASSE']));

  it('may follow or surround an apostrophe', () =>
    decide([], ["d'Artagnan", "Sant'Elia", "l'eau"], ["D'ARTAGNAN", "SANT'ELIA", "L'EAU", "L'eau"], ["D'artagnan", "Sant'elia", "L'Eau"]));

  it('of newer letters are unknown', () => decide([], ['ʉla', 'ɓa'], ['ʉla', 'ʉLA', 'Ɓa', 'ƁA'], ['Ʉla', 'ɄLA']));

  it('beyond U+FFFF are unknown', () => decide([], ['𞤢𞤣𞤤', '𐓷𐓘'], ['𞤢𞤣𞤤', '𐓷𐓘'], ['𞤀𞤣𞤤', '𞤀𞤁𞤂', '𐓏𐓘']));
});

describe('affix rules', () => {
  const rules = ['PFX 1 Y 1', 'PFX 1 0 un .', 'SFX 2 Y 2', 'SFX 2 0 ed .', 'SFX 2 e ing e', 'SFX 3 N 1', 'SFX 3 0 er .'];

  it('add and take away letters', () => decide(rules, ['bake/2', 'load/2'], ['bake', 'bakeed', 'baking', 'loaded', 'Baking', 'BAKING'], ['bak', 'loading', 'unbake']));

  it('combine only when both allow it and the word has both', () =>
    decide(rules, ['load/1,2,3', 'bake/1', 'sing/2'], ['unload', 'unloaded', 'loader', 'unbake', 'singed'], ['unloader', 'unbaking', 'unsinged', 'ununload', 'loadeder']));

  it('leave at least one letter unless FULLSTRIP is set', async () => {
    const rule = ['SFX 1 N 1', 'SFX 1 go went go'];
    await decide(rule, ['go/1', 'ago/1'], ['go', 'awent'], ['went']);
    await decide(['FULLSTRIP', ...rule], ['go/1'], ['went'], []);
  });

  it('may only take away, and may need capitals', () =>
    decide(['SFX 1 N 1', 'SFX 1 a 0 a', 'PFX 2 N 1', 'PFX 2 0 na .'], ['mama/1', 'Paris/2'], ['mam', 'Mam', 'MAM', 'naParis'], ['ma', 'naparis', 'Naparis', 'NAPARIS']));

  it('work with letters beyond U+FFFF and with accents apart', () =>
    decide(['SFX 1 N 1', 'SFX 1 𞤢 𞤫𞤤 𞤢', 'SFX 2 N 1', 'SFX 2 ọ̀ a ọ̀'], ['𞤣𞤢/1', 'kọ̀/2'], ['𞤣𞤢', '𞤣𞤫𞤤', 'ka'], ['𞤣', 'kọa']));
});

describe('numbers, full stops and hyphens', () => {
  it('accepts numbers without a list', () => decide([], ['x'], ['1', '2024', '1.5', '3,14', '10-12', '1.000.000,00'], ['1..2', '1-a', '12a', '-1a', '1/2', '10%']));

  it('ignores full stops at the end', () => decide([], ['word', 'etc.', 'a.b'], ['word.', 'word...', 'etc.', 'etc..', 'a.b', '.', ''], ['etc', '.word', 'wor.d']));

  it('accepts words joined with a hyphen, by default and when told so', async () => {
    const [words, yes, no] = [['foo', 'bar', 'Lyon'], ['foo-bar', 'Foo-bar', 'FOO-BAR', '-foo', 'bar-', 'foo-Lyon', 'foo-1', 'foo-bar-foo', 'foo--bar'], ['foo-baz', '-', '--']] as const;
    await decide([], [...words], [...yes], [...no]);
    await decide(['BREAK 3', 'BREAK -', 'BREAK ^-', 'BREAK -$'], [...words], [...yes], [...no]);
    await decide(['BREAK 0'], [...words], ['foo', '10-12'], ['foo-bar', '-foo', 'bar-']);
  });

  it('takes the parts of a word in capitals for small letters', () => decide([], ['Paris', 'Lyon', 'rue'], ['Paris-Lyon', 'PARIS-RUE'], ['PARIS-LYON']));

  it('gives up on words with ten hyphens or more', () =>
    decide([], ['a'], [Array(10).fill('a').join('-')], [Array(11).fill('a').join('-')]));
});

describe('directives', () => {
  it('IGNORE skips marks wherever they stand', () =>
    decide(['IGNORE \u064b\u064e\u0651'], ['مدرسة', 'كتاب'], ['مَدرسّة', 'كتاباً'.replace('ا\u064b', '\u064b'), 'كَتاب'], ['مدرس']));

  it('ICONV brings input into the spelling of the list, the longest match first', () =>
    decide(['ICONV 3', "ICONV ’ '", 'ICONV e\u0301 é', 'ICONV e ẹ'], ["l'été", 'ẹn'], ['l’e\u0301te\u0301', 'en', 'l’été'], ["l'ete"]));

  it('FORBIDDENWORD refuses one spelling and leaves its relatives alone', async () => {
    const aff = ['FORBIDDENWORD 9', 'SFX 1 N 1', 'SFX 1 0 s .'];
    await decide(aff, ['foo', 'bar', 'foo-bar/9'], ['foo', 'bar-foo'], ['foo-bar', 'Foo-bar', 'FOO-BAR']);
    await decide(aff, ['word/9', 'word/1'], ['words', 'WORDS'], ['word', 'Word', 'WORD']);
    await decide(aff, ['word/1', 'words/9', 'Bill/9', 'bill'], ['word', 'bill'], ['words', 'Bill', 'BILL']);
  });

  it('NOSUGGEST does not refuse anything', () => decide(['NOSUGGEST 8'], ['damn/8'], ['damn', 'Damn'], []));
});

describe('odd input', () => {
  it('refuses words of 300 bytes and more', async () => {
    const [long, longer] = ['ጸ'.repeat(99) + 'ab', 'ጸ'.repeat(100)];
    await decide([], [long, longer, 'x'.repeat(299)], [long, 'x'.repeat(299)], [longer]);
  });

  it('answers quickly whatever comes in', () => {
    const checker = createChecker(...files(['ICONV 1', 'ICONV x --', 'SFX 1 Y 1', 'SFX 1 0 a .', 'PFX 2 Y 1', 'PFX 2 0 a .'], ['a/1,2', '-']));
    const start = performance.now();
    for (const word of ['x'.repeat(50), '-'.repeat(299), 'a-'.repeat(140), 'a'.repeat(1_000_000), '\ud83d', '\0', '1'.repeat(299)]) {
      expect(typeof checker.check(word)).toBe('boolean');
      expect(Array.isArray(checker.suggest(word))).toBe(true);
    }
    expect(performance.now() - start).toBeLessThan(2000);
  });

  it('comes to an end when a conversion keeps making new hyphens', () => {
    const checker = createChecker(...files(['ICONV 1', 'ICONV a -a'], ['b']));
    expect([checker.check('a'), checker.check('b')]).toEqual([false, true]);
  });

  it('reads files with Windows line ends, a byte-order mark, empty lines, slashes and notes', () => {
    const checker = createChecker('\ufeffSET UTF-8\r\nFLAG num\r\nSFX 1 N 1\r\nSFX 1 0 s .\r\n', '\ufeff4\r\nword/1\r\n\r\nkm\\/h\r\nold\tpo:adj\r\n/x\r\n');
    expect(['word', 'words', 'km/h', 'old', '/x', 'km', 'h'].map((word) => checker.check(word))).toEqual([true, true, true, true, true, false, false]);
  });

  it('makes do with empty files', () => {
    const checker = createChecker('', '');
    expect(checker.check('word')).toBe(false);
    expect(checker.check('12')).toBe(true);
    expect(checker.suggest('word')).toEqual([]);
  });
});
