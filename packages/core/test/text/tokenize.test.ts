import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import type { LanguageSettings } from '../../src/types.ts';
import { defaultLanguage, normalizeText, tokenize } from '../../src/text/index.ts';
import { plainCleaning } from './helpers.ts';
import { referenceTokens } from './reference.ts';

const words = (text: string, language: LanguageSettings | string = 'en') =>
  Array.from(tokenize(text, typeof language === 'string' ? defaultLanguage(language) : language), (t) => t.word);
const starts = (text: string, tag = 'en') =>
  [...tokenize(text, defaultLanguage(tag))].filter((t) => t.sentenceStart).map((t) => t.word);

describe('words in real languages', () => {
  test('Armenian question, stress and exclamation marks stand inside words and are not spelling', () => {
    const tokens = [...tokenize('Ինչո՞ւ եկար։ Չգիտե՛մ, ասաց նա։', defaultLanguage('hy'))];
    expect(tokens.map((t) => t.word)).toEqual(['Ինչու', 'եկար', 'Չգիտեմ', 'ասաց', 'նա']);
    expect(tokens.map((t) => t.sentenceStart)).toEqual([true, false, true, false, false]);
    expect(tokens[0]).toMatchObject({ start: 0, end: 6 });
  });

  test('Hawaiian ʻokina is a letter, however it was typed', () => {
    const expected = ['ʻO', 'ka', 'ʻōlelo', 'Hawaiʻi', 'kēia'];
    expect(words('ʻO ka ʻōlelo Hawaiʻi kēia.', 'haw')).toEqual(expected);
    expect(words("'O ka ‘ōlelo Hawai’i kēia.", 'haw')).toEqual(expected);
  });

  test('an ʻokina in a language nobody configured is kept as an apostrophe, not lost', () => {
    expect(words('ʻolelo', 'xyz')).toEqual(["'olelo"]);
    expect(words('ʻolelo', { ...defaultLanguage('xyz'), wordChars: "'-ʻ" })).toEqual(['ʻolelo']);
  });

  test('Yoruba accents stay on their letters in any order', () => {
    const text = 'Ẹ̀kọ́ ni kọ́kọ́rọ́ àṣeyọrí';
    const expected = ['Ẹ̀kọ́', 'ni', 'kọ́kọ́rọ́', 'àṣeyọrí'].map((word) => word.normalize('NFC'));
    expect(words(text.normalize('NFC'), 'yo')).toEqual(expected);
    // Tone mark typed before the dot below.
    expect(words('E\u0300\u0323ko\u0301\u0323', 'yo')).toEqual([expected[0]]);
  });

  test('N’Ko: tone marks belong to words, the lengthening stroke does not, digits spoil a word', () => {
    expect(words('ߒߞߏ ߞߊ߲ߓߍ ߟߊߺߟߊ ߕߋ߬߂', 'nqo')).toEqual(['ߒߞߏ', 'ߞߊ߲ߓߍ', 'ߟߊߟߊ']);
  });

  test('Arabic vowel signs and tatweel are ignored but covered by the word', () => {
    const tokens = [...tokenize('كِتَابٌ جـــديد', defaultLanguage('ar'))];
    expect(tokens.map((t) => t.word)).toEqual(['كتاب', 'جديد']);
    expect(tokens[0]).toMatchObject({ start: 0, end: 7 });
  });

  test('Kashmiri keeps its vowel signs, because they are its spelling', () => {
    expect(words('کٲشُر', 'ks')).toEqual(['کٲشُر']);
    expect(words('کتابُ', 'fa')).toEqual(['کتاب']);
  });

  test('Persian keeps the zero-width non-joiner inside words only', () => {
    expect(words('می\u200cروم به خانه\u200cام\u200c.', 'fa')).toEqual(['می\u200cروم', 'به', 'خانه\u200cام']);
  });

  test('Malayalam: a final ZWJ after virama is part of the letter', () => {
    expect(words('അവന്\u200d വന്നു', 'ml')).toEqual(['അവന്\u200d', 'വന്നു']);
  });

  test('Mongolian vowel separator does not cut the word', () => {
    expect(words('ᠴᠠᠭ\u180eᠠ', 'mn-Mong')).toEqual(['ᠴᠠᠭ\u180eᠠ']);
  });

  test('Hebrew: points are ignored, gershayim are kept, maqaf separates', () => {
    expect(words('שָׁלוֹם צה״ל בית־ספר', 'he')).toEqual(['שלום', 'צה״ל', 'בית', 'ספר']);
  });

  test('Yiddish needs its points', () => {
    expect(words('אַ ייִדיש'.normalize('NFC'), 'yi')).toEqual(['אַ', 'ייִדיש'].map((word) => word.normalize('NFC')));
  });

  test('French and Italian elision makes one word, whichever apostrophe', () => {
    expect(words("L’eau d'été qu‘il", 'fr')).toEqual(["L'eau", "d'été", "qu'il"]);
    expect(words("un po' d´acqua", 'it')).toEqual(['un', 'po', "d'acqua"]);
  });

  test('apostrophes at the edge count where the language uses them', () => {
    expect(words("Dis 'n boom", 'af')).toEqual(['Dis', "'n", 'boom']);
    expect(words('ta’ ma’ l-art', 'mt')).toEqual(["ta'", "ma'", 'l-art']);
  });

  test('Catalan middle dot, Hindi danda, Ethiopic word space', () => {
    expect(words('El col·legi', 'ca')).toEqual(['El', 'col·legi']);
    expect(words('नमस्ते दुनिया। यह', 'hi')).toEqual(['नमस्ते', 'दुनिया', 'यह']);
    expect(words('ሰላም፡ለዓለም።', 'am')).toEqual(['ሰላም', 'ለዓለም']);
  });

  test('letters outside the BMP: offsets are UTF-16 and digits are recognised', () => {
    const tokens = [...tokenize('𞤆𞤵𞤤𞤢𞤪 𞤀𞤣𞤤𞤢𞤥𞥑', defaultLanguage('ff-Adlm'))];
    expect(tokens).toEqual([{ start: 0, end: 10, word: '𞤆𞤵𞤤𞤢𞤪', sentenceStart: true }]);
  });

  test('zero-width spaces separate words in Khmer and vanish elsewhere', () => {
    expect(words('ខ្មែរ\u200bភាសា', 'km')).toEqual(['ខ្មែរ', 'ភាសា']);
    expect(words('ab\u200bcd')).toEqual(['abcd']);
  });
});

describe('word characters', () => {
  test('need a letter on both sides, or one side at the edges', () => {
    expect(words("rock-'n'-roll -a- well-known")).toEqual(['rock', 'n', 'roll', 'a', 'well-known']);
    const language = { ...defaultLanguage('en'), wordChars: "'-", edgeChars: "'" };
    expect(words("'n' ''a ab''", language)).toEqual(["'n'", "'a", "ab'"]);
  });

  test('digits belong to words only when listed', () => {
    expect(words('abc123 3rd H2O m² COVID-19 1990-ben x')).toEqual(['m', 'COVID', 'ben', 'x']);
    const squamish = { ...defaultLanguage('squ'), wordChars: "'7", edgeChars: '7' };
    expect(words('Sḵwx̱wú7mesh 7í7x̱wán 1977a', squamish)).toEqual(['Sḵwx̱wú7mesh', '7í7x̱wán']);
  });

  test('apostrophe null leaves every apostrophe as it is', () => {
    const language = { ...defaultLanguage('en'), wordChars: "'’", apostrophe: null };
    expect(words("don't don’t don`t", language)).toEqual(["don't", 'don’t', 'don', 't']);
  });

  test('runs without a real letter, and runs no dictionary could hold, are not words', () => {
    expect(words("ʼ ʻʻ ' ـ", 'xyz')).toEqual(['ـ']);
    expect(words('ـ', 'ar')).toEqual([]);
    expect(words(`${'a'.repeat(99)} ${'b'.repeat(100)} c`)).toEqual(['a'.repeat(99), 'c']);
  });

  test('look-alike letters are repaired only on request', () => {
    const mixed = 'cлово'; // Latin c
    const language = defaultLanguage('ru');
    expect([...tokenize(mixed, language)][0]!.word).toBe(mixed);
    expect([...tokenize(mixed, language, { fixMixedScripts: true })][0]!.word).toBe('слово');
  });
});

describe('addresses are skipped whole', () => {
  test.each([
    ['see https://example.org/a_(b)?q=ä&x=1 now', ['see', 'now']],
    ['(www.example.hu/oldal), then', ['then']],
    ['write to jöran.b@example.se. Thanks', ['write', 'to', 'Thanks']],
    ['hi @some_name and #hash_tag!', ['hi', 'and']],
    ['open C:\\Users\\me\\file.txt or /home/me/file or ~/notes', ['open', 'or', 'or']],
    ['read docs/readme.md and körte.pdf please', ['read', 'and', 'please']],
    ['at example.com.', ['at']],
    ['#می\u200cروم خوب', ['خوب']],
  ])('%s', (text, expected) => expect(words(text)).toEqual(expected));

  test.each([
    ['and/or he/she km/h', ['and', 'or', 'he', 'she', 'km', 'h']],
    ['End.Start of it', ['End', 'Start', 'of', 'it']],
    ['a casa.Com isso', ['a', 'casa', 'Com', 'isso']],
    ['C# and # alone, @ too', ['C', 'and', 'alone', 'too']],
  ])('but not what only looks a little like one: %s', (text, expected) => expect(words(text)).toEqual(expected));

  test('an address does not end the sentence, the full stop after it does', () => {
    expect(starts('Ask me@example.org Anna. Or https://example.org. Then go')).toEqual(['Ask', 'Or', 'Then']);
  });

  test('hostile input stays fast', () => {
    const started = performance.now();
    for (const piece of ['a/', 'a@', '#', '.com', 'a.', '/', '\\', '://', "'", 'a:']) words(piece.repeat(200_000));
    words(`${'a'.repeat(1_000_000)}/`);
    words(`x${' '.repeat(1_000_000)}`);
    expect(performance.now() - started).toBeLessThan(10_000);
  });
});

describe('sentence starts', () => {
  test('after sentence ends, through quotes, brackets, dashes and verse numbers', () => {
    expect(starts('One two. “Three four?” (Five) six… Seven')).toEqual(['One', 'Three', 'Five', 'Seven']);
    expect(starts('– Yes, Mary said.\n3 And God\n* Item one')).toEqual(['Yes', 'And', 'Item']);
  });

  test.each(['.', '!', '?', '…', '։', '؟', '۔', '।', '॥', '።'])('%s ends a sentence', (mark) => {
    expect(starts(`aa bb${mark} cc dd`)).toEqual(['aa', 'cc']);
  });

  test('not after a comma, colon or a word with digits', () => {
    expect(starts('So, Anna: Bela; Cili (Dora) etc., Emil')).toEqual(['So']);
    expect(starts('3rd Avenue')).toEqual([]);
  });

  test('direct speech after a comma or colon starts with a capital that says nothing', () => {
    expect(starts('He said: “Go home, Anna,” and “Come” she said')).toEqual(['He', 'Go']);
    expect(starts("Then, 'Why' he")).toEqual(['Then', 'Why']);
  });
});

describe('properties', () => {
  const pieces = [
    'a', 'B', 'é', 'e\u0301', 'ı', 'İ', 'א', 'ש\u05c1', 'ա', '՞', '՝', 'ʻ', 'ʼ', 'ꞌ', "'", '’', '`', '-', '·', '\u200c',
    '\u200d', '\u180e', 'क', '\u094d', 'ن', '\u064e', 'ـ', '7', '٣', '߁', '𞤀', '𞤢', '𞥑', '.', '!', '…', '։', '؟', ',', ':',
    ' ', ' ', '\n', '\u00a0', '"', '«', '»', '(', ')', '—', '•', '\u00ad', '²', '\ud83d\ude00', '\ud800',
  ];
  const text = fc.array(fc.constantFrom(...pieces), { maxLength: 40 }).map((parts) => parts.join(''));
  const language = fc.record({
    tag: fc.constant('xyz'),
    name: fc.constant(''),
    direction: fc.constant('ltr' as const),
    wordChars: fc.constantFrom("'-", '-', "'7·", 'ʻ-', "’'"),
    edgeChars: fc.constantFrom('', "'", '7', '-ʻ'),
    ignoreChars: fc.constantFrom('', '՞\u064eـ', '\u05c1'),
    apostrophe: fc.constantFrom(null, "'", '’', 'ʼ'),
    casing: fc.constant('default' as const),
    splitAtHyphen: fc.constant(true),
  });

  test('the scanner finds what the reference implementation finds', async () => {
    await fc.assert(
      fc.property(text, language, (value, settings) => {
        const found = Array.from(tokenize(value, settings), ({ start, end, sentenceStart }) => ({ start, end, sentenceStart }));
        expect(found).toEqual(referenceTokens(value, settings));
      }),
      { numRuns: 1500 },
    );
  });

  test('tokens are in order, never overlap, and a word read again is the same word', async () => {
    // These four are letters and may end a word. Written as the project's apostrophe they may not, so it reads differently.
    const raws = fc.string({ unit: 'grapheme', maxLength: 60 }).map((raw) => raw.replace(/[ʼʻꞌꞋ]/g, 'a'));
    await fc.assert(
      fc.property(raws, language, (raw, settings) => {
        const value = normalizeText(raw, settings, plainCleaning);
        let last = 0;
        for (const { start, end, word } of tokenize(value, settings)) {
          expect(start).toBeGreaterThanOrEqual(last);
          expect(end).toBeGreaterThan(start);
          expect(word).toBe(word.normalize('NFC'));
          expect(Array.from(tokenize(word, settings), (t) => t.word)).toEqual([word]);
          last = end;
        }
      }),
      { numRuns: 1000 },
    );
  });
});
