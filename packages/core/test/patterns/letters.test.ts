import { describe, expect, test } from 'vitest';
import { prepareIndex } from '../../src/patterns/index.ts';
import { letters, startsInsideLetter } from '../../src/patterns/letters.ts';
import { lexiconOf } from './helpers.ts';

describe('letters', () => {
  test.each([
    ['Turkish', 'ığüş', ['ı', 'ğ', 'ü', 'ş']],
    ['Yoruba, an accent of its own', 'ẹ́kọ́', ['ẹ́', 'k', 'ọ́']],
    ['Hindi, vowel signs count, the virama does not', 'क्या', ['क्', 'य', 'ा']],
    ['Thai, tone marks stay with what they stand on', 'น้ำ', ['น้', 'ำ']],
    ['Arabic with vowel signs', 'كِتَاب', ['كِ', 'تَ', 'ا', 'ب']],
    ['Hebrew with points', 'שָׁלוֹם', ['שָׁ', 'ל', 'וֹ', 'ם']],
    ['Persian joiner', 'می\u200cروم', ['م', 'ی', '\u200c', 'ر', 'و', 'م']],
    ['Adlam, beyond the BMP', '𞤢𞤣', ['𞤢', '𞤣']],
    ['Adlam with a mark', '𞤢𞥄𞤣', ['𞤢𞥄', '𞤣']],
    ['nothing', '', []],
  ])('%s: %s', (_, word, expected) => {
    const parts = expected.map((part) => part.normalize('NFC'));
    expect(letters(word.normalize('NFC'))).toEqual(parts);
  });

  test('knows where a cut would tear off an accent', () => {
    expect(startsInsideLetter('\u0301k')).toBe(true);
    expect(startsInsideLetter('k\u0301')).toBe(false);
    expect(startsInsideLetter('ा')).toBe(false);
    expect(startsInsideLetter('')).toBe(false);
  });
});

/** The vowels found in a text, in code point order. */
function vowelsOf(text: string, tag: string): string {
  const { alphabet, vowels } = prepareIndex(lexiconOf(text, tag));
  return [...alphabet].flatMap(([letter, code]) => (vowels[code] ? [letter] : [])).sort().join('');
}

describe('vowels are found without being told', () => {
  test('in Turkish', () => {
    const text = `
      bir gün küçük bir çocuk evden çıktı ve ormana gitti orada güzel bir kuş gördü kuş ona dedi ki neden yalnız geziyorsun
      çocuk güldü ben yalnız değilim dedi gölge benimle geliyor kuş uçtu gitti çocuk da eve döndü annesi kapıda bekliyordu
      nerede kaldın diye sordu ormanda bir dost buldum dedi çocuk sonra yemek yediler ve erkenden uyudular`;
    expect(vowelsOf(text, 'tr')).toBe('aeiouöüı');
  });

  test('in Armenian', () => {
    const text = `
      մի անգամ մի փոքրիկ տղա դուրս եկավ տանից և գնաց անտառ այնտեղ նա տեսավ մի գեղեցիկ թռչուն թռչունը հարցրեց ինչու ես մենակ
      տղան ծիծաղեց և պատասխանեց ես մենակ չեմ արևը ինձ հետ է թռչունը թռավ գնաց տղան էլ վերադարձավ տուն մայրը սպասում էր դռան մոտ
      որտեղ էիր հարցրեց նա անտառում ընկեր գտա ասաց տղան հետո նրանք ճաշեցին և քնեցին`;
    const found = vowelsOf(text, 'hy');
    expect(found).toContain('ա');
    expect(found).toContain('ե');
    expect(found).toContain('ի');
    expect(found).not.toMatch(/[տնրսմկ]/);
  });
});
