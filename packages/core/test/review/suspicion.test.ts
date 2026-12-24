import { readFileSync } from 'node:fs';
import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { suspicion } from '../../src/review/index.ts';
import type { Lexicon, Suspicion, SuspicionReason } from '../../src/types.ts';
import { seededRandom, type Casing } from '../../src/util.ts';
import { averagePrecision, language, lexicon, plantMistakes } from './helpers.ts';

const times = (count: number, word: string): string[] => Array<string>(count).fill(word);

function of(lex: Lexicon, all: Suspicion[], word: string): Suspicion {
  const id = lex.byKey.get(word);
  if (id === undefined) throw new Error(`${word} is not in the test text`);
  return all[id]!;
}

function judge(sources: (string | string[])[], casing: Casing = 'default') {
  const lex = lexicon(sources, casing);
  const all = suspicion(lex, language({ casing }));
  return {
    of: (word: string) => of(lex, all, word),
    reason: <K extends SuspicionReason['kind']>(word: string, kind: K) =>
      of(lex, all, word).reasons.find((r): r is Extract<SuspicionReason, { kind: K }> => r.kind === kind),
  };
}

/** An invented language with vowel harmony, twelve endings and Zipf-distributed words. */
function harmonicText(words: number, seed: number): string[] {
  const random = seededRandom(seed);
  const pick = (s: string): string => s[Math.floor(random() * s.length)]!;
  const roots = Array.from({ length: 4000 }, (_, i) => {
    const vowels = i % 2 ? 'eiöü' : 'aıou';
    let root = '';
    for (let s = 0; s < 1 + (i % 3) + (i > 200 ? 1 : 0); s++) root += pick('bcdfgklmnprstvyz') + pick(vowels) + (random() < 0.3 ? pick('nrlksm') : '');
    return { root, back: i % 2 === 0 };
  });
  const endings = ['', 'lAr', 'dA', 'nIn', 'Im', 'dAn', 'A', 'lArdA', 'ImIz', 'lI', 'sIz', 'lIk'];
  const zipf = (n: number): number => Math.min(n - 1, Math.floor(Math.exp(random() * Math.log(n + 1)) - 1));
  return Array.from({ length: words }, () => {
    const { root, back } = roots[zipf(roots.length)]!;
    return root + endings[zipf(endings.length)]!.replaceAll('A', back ? 'a' : 'e').replaceAll('I', back ? 'ı' : 'i');
  });
}

describe('single signals', () => {
  test('a word with nothing odd about it scores 0 and has no reasons', () => {
    const { of } = judge(['su su ev ev', 'su ev ev su']);
    expect(of('su')).toEqual({ score: 0, reasons: [] });
  });

  test('a rare word one letter from a common one names that word', () => {
    const { of, reason } = judge([[...times(60, 'zaman'), 'zmaan', ...times(20, 'orada')]]);
    expect(reason('zmaan', 'near-common')).toEqual({ kind: 'near-common', word: 'zaman', count: 60 });
    expect(of('zmaan').score).toBeGreaterThan(0.5);
    expect(of('zaman').score).toBe(0);
  });

  test('the closer rival wins over a more distant but equally common one', () => {
    const { reason } = judge([[...times(40, 'kapak'), ...times(400, 'kapat'), 'kapap']]);
    expect(reason('kapap', 'near-common')?.word).toBe('kapat');
  });

  test('a difference in the ending counts less than one inside the word', () => {
    // Same letters added to words of the same shape, once at the end and once in the middle.
    const { of } = judge([[...times(50, 'karanlık'), 'karanlıka', ...times(50, 'karamlık'), 'karaamlık']]);
    expect(of('karanlıka').score).toBeLessThan(of('karaamlık').score);
  });

  test('neighbours of very short words mean little', () => {
    const { reason } = judge([[...times(30, 'da'), 'de', ...times(30, 'karanlık'), 'karenlık']]);
    expect(reason('de', 'near-common')).toBeUndefined();
    expect(reason('karenlık', 'near-common')?.word).toBe('karanlık');
  });

  test('a missing tone mark is one slip, also when the mark is a character of its own', () => {
    const { reason } = judge([[...times(40, 'ọmọ\u0300we'), 'ọmọwe']]);
    expect(reason('ọmọwe', 'near-common')?.word).toBe('ọmọ\u0300we');
  });

  test('works on letters outside the BMP', () => {
    const { reason } = judge([[...times(40, '𞤸𞤢𞤤𞤢'), '𞤸𞤢𞤤𞤤𞤢']], 'default');
    expect(reason('𞤸𞤢𞤤𞤤𞤢', 'near-common')?.word).toBe('𞤸𞤢𞤤𞤢');
  });

  test('mixed scripts are almost certainly a mistake', () => {
    const { of, reason } = judge([['сhоol', ...times(3, 'school'), 'книга', 'kniga']]);
    expect(reason('сhоol', 'mixed-script')).toBeDefined();
    expect(of('сhоol').score).toBeGreaterThan(0.85);
    expect(reason('книга', 'mixed-script')).toBeUndefined();
    expect(reason('kniga', 'mixed-script')).toBeUndefined();
  });

  test('a letter borrowed from another script is fine where the language is written with it', () => {
    const words = Array.from({ length: 40 }, (_, i) => `θa${'ptkmnslw'[i % 8]}${'aeiou'[i % 5]}`);
    const { reason } = judge([[...new Set(words), 'qʼa', 'sʼi']]);
    expect(reason('θapa', 'mixed-script')).toBeUndefined();
    // ʼ belongs to no script, so it never makes a word mixed.
    expect(reason('qʼa', 'mixed-script')).toBeUndefined();
  });

  test('kana with Chinese characters is ordinary writing', () => {
    expect(judge(['食べる 人々 ひと']).reason('食べる', 'mixed-script')).toBeUndefined();
  });

  test('three equal letters in a row', () => {
    const { of, reason } = judge(['çok çok çoook evet evet']);
    expect(reason('çoook', 'repeated-letter')).toEqual({ kind: 'repeated-letter', letters: 'ooo' });
    expect(of('çoook').score).toBeGreaterThan(0.4);
  });

  test('three equal letters are fine in a language that has them', () => {
    const { reason } = judge([[...times(4, 'jäääär'), ...times(3, 'töööö'), ...times(5, 'puuusk'), 'jäääärne']]);
    expect(reason('jäääärne', 'repeated-letter')).toBeUndefined();
  });

  test('seen once, and seen in one source against the odds', () => {
    const { reason } = judge([
      [...times(4, 'dere'), ...times(6, 'tepe'), 'orman'],
      [...times(10, 'tepe')],
      [...times(10, 'tepe')],
    ]);
    expect(reason('orman', 'seen-once')).toBeDefined();
    expect(reason('orman', 'one-source')).toBeUndefined();
    expect(reason('dere', 'one-source')).toBeDefined();
    expect(reason('dere', 'seen-once')).toBeUndefined();
    expect(reason('tepe', 'one-source')).toBeUndefined();
  });

  test('with a single source, being in one source says nothing', () => {
    expect(judge(['dere dere dere tepe']).reason('dere', 'one-source')).toBeUndefined();
  });

  test('a word only seen with a capital may be a name, which is not suspicious in itself', () => {
    const { of, reason } = judge(['orada Leyla var . burada Leyla var . Belki orada . Belki burada']);
    expect(reason('leyla', 'maybe-name')).toBeDefined();
    expect(of('leyla').score).toBe(0);
    // Only at the start of sentences: the capital says nothing.
    expect(reason('belki', 'maybe-name')).toBeUndefined();
  });

  test('odd letters are pointed out as briefly as possible', () => {
    const { reason } = judge([[...harmonicText(3000, 5), 'kaqarda', 'bertbn']]);
    // q is not a letter of this language; t and b are, but not next to each other.
    expect(reason('kaqarda', 'odd-letters')?.letters).toBe('q');
    expect(reason('bertbn', 'odd-letters')?.letters).toMatch(/^(tb|bn)$/);
  });
});

describe('ranking of planted mistakes', () => {
  /** Average precision of the score and of "rarest first", over a few sets of random mistakes. */
  function rank(text: string[], casing: Casing, oneIn: number): { score: number; frequency: number } {
    let score = 0;
    let frequency = 0;
    const runs = 5;
    for (let seed = 1; seed <= runs; seed++) {
      const { words, mistakes } = plantMistakes(text, oneIn, casing, seed);
      const lex = lexicon([words], casing);
      const labels = lex.entries.map((e) => mistakes.has(e.key));
      score += averagePrecision(suspicion(lex, language({ casing })).map((s) => s.score), labels) / runs;
      frequency += averagePrecision(lex.entries.map((e) => -e.count), labels) / runs;
    }
    return { score, frequency };
  }

  test('invented agglutinative language', () => {
    const { score, frequency } = rank(harmonicText(15_000, 1), 'default', 100);
    expect(frequency).toBeLessThan(0.1);
    expect(score).toBeGreaterThan(0.5);
    expect(score).toBeGreaterThan(5 * frequency);
  });

  // Fewer than 3,000 running words each, so this is also the test for very small projects.
  // Mistakes among about 700 different words; a random order would score about 0.05.
  test.each([
    ['Turkish', 'tur', 'turkic', 0.3],
    ['Armenian', 'hye', 'default', 0.4],
    ['Yoruba, with combining tone marks', 'yor', 'default', 0.45],
    ['Hindi, with vowel signs and no capitals', 'hin', 'none', 0.35],
  ] as const)('%s', (_name, file, casing, atLeast) => {
    const text = readFileSync(new URL(`./texts/${file}.txt`, import.meta.url), 'utf8').match(/[\p{L}\p{M}'’]+/gu)!;
    const { score, frequency } = rank(text, casing, 33);
    expect(score).toBeGreaterThan(atLeast);
    expect(score).toBeGreaterThan(4 * frequency);
  });

  test('common correct words are rarely held back', () => {
    const { words, mistakes } = plantMistakes(harmonicText(15_000, 2), 100, 'default', 1);
    const lex = lexicon([words]);
    const all = suspicion(lex, language());
    const common = lex.entries.filter((e) => e.count >= 3 && !mistakes.has(e.key));
    const heldBack = common.filter((e) => all[e.id]!.score > 0.4);
    expect(common.length).toBeGreaterThan(500);
    expect(heldBack.length / common.length).toBeLessThan(0.02);
  });
});

describe('any input', () => {
  test('gives one answer per entry, between 0 and 1, and the same one every time', async () => {
    const words = fc.array(fc.string({ unit: 'binary', minLength: 1, maxLength: 12 }).filter((w) => !/\s|^\.$/.test(w)), { maxLength: 60 });
    await fc.assert(
      fc.property(words, (list) => {
        const lex = lexicon([list]);
        const all = suspicion(lex, language());
        expect(all).toHaveLength(lex.entries.length);
        for (const { score } of all) {
          expect(score).toBeGreaterThanOrEqual(0);
          expect(score).toBeLessThanOrEqual(1);
        }
        expect(suspicion(lex, language())).toEqual(all);
      }),
    );
  });

  test('does not depend on the order in which words were first met', () => {
    const text = plantMistakes(harmonicText(1500, 3), 30, 'default', 1).words;
    const byWord = (words: string[]) => {
      const lex = lexicon([words]);
      const all = suspicion(lex, language());
      return new Map(lex.entries.map((e) => [e.key, all[e.id]]));
    };
    const forwards = byWord(text);
    const backwards = byWord(text.toReversed());
    for (const [key, value] of forwards) expect(backwards.get(key), key).toEqual(value);
  });

  test('survives a "word" of 200,000 letters and 70,000 different characters', () => {
    const everything = Array.from({ length: 70_000 }, (_, i) => String.fromCodePoint(0x20000 + i));
    const lex = lexicon([['a'.repeat(200_000), ...everything, 'normal', 'normal']]);
    const all = suspicion(lex, language());
    expect(all).toHaveLength(70_002);
    expect(all.every((s) => s.score >= 0 && s.score <= 1)).toBe(true);
  });

  test('an empty project', () => {
    expect(suspicion(lexicon([]), language())).toEqual([]);
  });
});
