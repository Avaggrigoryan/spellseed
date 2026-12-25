import { createChecker } from '@spellseed/checker';
import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { compileDictionary } from '../../src/hunspell/index.ts';
import { planFolds } from '../../src/measure/folds.ts';
import { forecastDouble, gradeOf, inHundred, measure } from '../../src/measure/index.ts';
import { wordStates } from '../../src/review/index.ts';
import type { Lexicon, Project, ReportCard } from '../../src/types.ts';
import { seededRandom } from '../../src/util.ts';
import { decide, lexicon, project } from '../review/helpers.ts';
import { endings } from './helpers.ts';

function card(p: Project, lex: Lexicon): ReportCard {
  return measure(p, lex, wordStates(p, lex, []))!;
}

describe('planFolds', () => {
  const words = (count: number) => Array<string>(count).fill('a');
  const sizes = (lex: Lexicon) => planFolds(lex).folds.map((fold) => fold.reduce((sum, p) => sum + p.end - p.start, 0));

  test('holds out whole sources when at least five are big enough', () => {
    const lex = lexicon([words(300), words(100), words(200), words(100), words(150), words(5), words(40)], 'default', 50);
    const plan = planFolds(lex);
    expect(plan.heldOut).toBe('sources');
    expect(sizes(lex)).toEqual([300, 200, 150, 140, 105]);
    for (const [source, range] of lex.sources.map((_, i) => [i, lex.blocks.filter((b) => b.source === i)] as const)) {
      const homes = plan.folds.filter((fold) => fold.some((p) => range.some((b) => b.start === p.start)));
      expect(homes, `source ${source}`).toHaveLength(1);
    }
  });

  test('deals out passages when a source is too small to count', () => {
    // The fifth source has 19 of 1,019 words, less than 2 %.
    const lex = lexicon([words(250), words(250), words(250), words(250), words(19)], 'default', 50);
    expect(planFolds(lex).heldOut).toBe('passages');
    expect(sizes(lex)).toEqual([219, 200, 200, 200, 200]);
  });

  test('cuts a very short text into equal parts', () => {
    expect(sizes(lexicon([words(12)]))).toEqual([2, 2, 3, 2, 3]);
    expect(sizes(lexicon([words(3)]))).toEqual([1, 1, 1]);
    expect(sizes(lexicon([[]]))).toEqual([]);
  });

  test('puts every word into exactly one fold', () => {
    const random = seededRandom(4);
    for (let run = 0; run < 50; run++) {
      const lex = lexicon(Array.from({ length: Math.floor(random() * 9) }, () => words(Math.floor(random() * 120))), 'default', 25);
      const times = new Uint8Array(lex.tokens.length);
      for (const fold of planFolds(lex).folds) for (const { start, end } of fold) for (let i = start; i < end; i++) times[i]!++;
      expect([...times]).toEqual(Array(lex.tokens.length).fill(1));
    }
  });
});

describe('measure, worked out by hand', () => {
  // Five sources of three words, so each is one fold.
  const sources = ['a b c', 'a b d', 'a b e', 'a b c', 'a f b'];

  test('a word that was reviewed counts only if the rest of the text has it', () => {
    const p = project({ decisions: decide('yes', 'a', 'b', 'c', 'd', 'e', 'f') });
    const report = card(p, lexicon(sources));
    // c is in two sources; d, e and f are known only from the text that is held out.
    expect(report.running).toEqual({ value: 0.8, low: 0.6667, high: 1 });
    expect(report.distinct).toEqual({ value: 0.8, low: 0.6667, high: 1 });
    expect(report).toMatchObject({ heldOut: 'sources', folds: 5, textWords: 15, distinctWords: 6, falseAlarmsPerPage: 50, grade: 'not-enough-text', forecastDouble: null });
  });

  test('refused words are left out, undecided ones count against', () => {
    const decided = [...decide('yes', 'a', 'b', 'c'), ...decide('no', 'd', 'e')];
    // Without either of its sources, c would have been seen once; five of six words that rare or
    // more frequent were decided. d and e are left out, and nobody decided about f.
    const shares = [(2 + 5 / 6) / 3, 2 / 2, 2 / 2, (2 + 5 / 6) / 3, 2 / 3];
    const { running } = card(project({ decisions: decided }), lexicon(sources));
    expect(running.value).toBeCloseTo(shares.reduce((a, b) => a + b) / 5, 4);
    expect(running).toMatchObject({ low: 0.6667, high: 1 });
  });

  test('an automatically accepted word has to be frequent enough without the held-out part', () => {
    const lex = lexicon(sources);
    // a and b occur five times, four of them outside any one source.
    expect(card(project({ review: { autoMinCount: 4 } }), lex).running.value).toBe(0.6667);
    expect(card(project({ review: { autoMinCount: 5 } }), lex).running.value).toBe(0);
  });

  test('a form counts when its confirmed word is in the rest, even if the form is not', () => {
    const lex = lexicon(['ev evler', 'ev evde', 'ev evim', 'göl gölün', 'göl ev']);
    const p = project({ patterns: [endings(['ev', 'göl'], ['ler', 'de', 'im'])], review: { autoAccept: false } });
    // The pattern does not make gölün; everything else follows from ev and göl.
    expect(card(p, lex).running).toEqual({ value: 0.9, low: 0.5, high: 1 });
    const unconfirmed = project({ patterns: [endings(['göl'], ['ler', 'de', 'im'])], review: { autoAccept: false } });
    expect(card(unconfirmed, lex).running.value).toBe(0.2);
  });

  test('hyphenated words follow their pieces', () => {
    const lex = lexicon(['ev göl', 'ev göl', 'ev-göl su', 'ev su', 'göl-yol ev']);
    const p = project({ decisions: decide('yes', 'ev', 'göl', 'su', 'yol') });
    expect(card(p, lex).running).toEqual({ value: 0.9, low: 0.5, high: 1 });
    p.language.splitAtHyphen = false;
    // Now the two hyphenated words are open, so three of five words are decided, and göl and su,
    // which without some source are seen only once, count for 3/5.
    const seenOnce = 3 / 5;
    const shares = [(1 + seenOnce) / 2, (1 + seenOnce) / 2, seenOnce / 2, (1 + seenOnce) / 2, 1 / 2];
    expect(card(p, lex).running.value).toBeCloseTo(shares.reduce((a, b) => a + b) / 5, 4);
  });

  test('a rare word counts only as much as words that rare were really looked at', () => {
    // x is seen twice and was reviewed. Without either source it would have been seen once, and of
    // the ten words seen once only three were reviewed.
    const lex = lexicon(['x p q r', 'x s t u', 'a v w', 'a y z', 'a a']);
    const p = project({ decisions: decide('yes', 'x', 'p', 'q', 's', 'a') });
    const x = 3 / 10;
    expect(card(p, lex).running.value).toBeCloseTo((x / 4 + x / 4 + 1 / 3 + 1 / 3 + 1) / 5, 4);
  });

  test('gives what dictionaries really built without the held-out text recognise in it', async () => {
    const word = fc.constantFrom('ev', 'evler', 'evde', 'göl', 'göller', 'göller-ev', 'su', 'suler', 'yol', 'ev-göl', 'su-yol');
    await fc.assert(
      fc.property(
        fc.array(fc.array(word, { minLength: 4, maxLength: 12 }), { minLength: 5, maxLength: 5 }),
        fc.integer({ min: 1, max: 4 }),
        fc.subarray(['ev', 'göl', 'su']),
        (texts, autoMinCount, confirmed) => {
          const build = (sources: string[][], bases: string[]) => {
            const p = project({ review: { autoMinCount }, patterns: bases.length ? [endings(bases, ['ler', 'de'])] : [] });
            return { p, lex: lexicon(sources) };
          };
          const shares = texts.map((held, i) => {
            const rest = texts.filter((_, other) => other !== i);
            // Nobody could have confirmed a word that is not in the rest.
            const { p, lex } = build(rest, confirmed.filter((base) => rest.flat().some((w) => w === base)));
            const { aff, dic } = compileDictionary(p, lex, wordStates(p, lex, []));
            const { check } = createChecker(aff, dic);
            return held.filter((w) => check(w)).length / held.length;
          });
          const { p, lex } = build(texts, confirmed);
          expect(card(p, lex).running.value).toBeCloseTo(shares.reduce((a, b) => a + b) / 5, 3);
        },
      ),
      { numRuns: 200 },
    );
  });

  test('mistakes caught in unknown words earn nothing, because those are underlined anyway', () => {
    const lex = lexicon(['kitap kalem defter', 'silgi kitap masalar']);
    expect(card(project({ review: { autoAccept: false } }), lex).typosCaught).toBe(0);
    expect(card(project({ review: { autoAccept: false }, decisions: decide('yes', 'kitap') }), lex).typosCaught).toBe(1);
  });

  test('no running text, no report', () => {
    expect(measure(project(), lexicon([]), [])).toBeNull();
  });

  test.each([1, 2, 3, 7])('a text of %i words gives numbers, not nonsense', (count) => {
    const report = card(project({ review: { autoMinCount: 1 } }), lexicon([Array<string>(count).fill('ev')]));
    expect(report.running.value).toBe(count === 1 ? 0 : 1);
    expect(report.curve.every((c) => Number.isFinite(c.running) && c.words > 0)).toBe(true);
    expect(report).toMatchObject({ forecastDouble: null, typosCaught: 0, grade: 'not-enough-text' });
  });

  test('a text of nothing but refused words', () => {
    const report = card(project({ decisions: decide('no', 'teh') }), lexicon(['teh teh teh teh teh teh']));
    expect(report).toMatchObject({ running: { value: 0, low: 0, high: 0 }, typosCaught: 0, curve: [] });
  });

  test('the same project gives the same report', () => {
    const lex = lexicon([Array.from({ length: 6000 }, (_, i) => `w${'abcdefgh'[i % 7]}${'xyz'[(i * i) % 3]}`)]);
    expect(card(project(), lex)).toEqual(card(project(), lex));
  });
});

describe('forecastDouble', () => {
  const curveOf = (unknown: (words: number) => number) => [1000, 2000, 4000, 6000, 8000].map((words) => ({ words, running: 1 - unknown(words) }));

  test('extends a straight line exactly', () => {
    expect(forecastDouble(curveOf((n) => n ** -0.4))).toBeCloseTo(1 - 16_000 ** -0.4, 10);
  });

  test('is not held back by a slow start', () => {
    // With 1,000 and 2,000 words hardly anything is seen often enough to be accepted.
    const line = (n: number) => n ** -0.4;
    const slowStart = curveOf((n) => (n < 4000 ? line(n) * 2 : line(n)));
    expect(forecastDouble(slowStart)).toBeCloseTo(1 - line(16_000), 10);
  });

  test('promises no more than the last step brought when the curve flattens', () => {
    // The 10 % that nobody reviewed do not go away with more text.
    const flattening = (n: number) => 0.1 + n ** -0.4;
    const forecast = forecastDouble(curveOf(flattening))!;
    const lastRate = Math.log(flattening(8000) / flattening(6000)) / Math.log(8 / 6);
    expect(forecast).toBeCloseTo(1 - flattening(8000) * 2 ** lastRate, 10);
    expect(forecast).toBeGreaterThan(1 - flattening(8000));
  });

  test('never falls below what is there already', () => {
    const worse = curveOf((n) => (n < 8000 ? 0.2 : 0.21));
    expect(forecastDouble(worse)).toBeCloseTo(0.79, 10);
  });

  test('has nothing to say about a curve that is too short or empty, and nothing to add to a full one', () => {
    expect(forecastDouble([])).toBeNull();
    expect(forecastDouble(curveOf((n) => n ** -0.4).slice(0, 2))).toBeNull();
    expect(forecastDouble(curveOf(() => 1))).toBeNull();
    expect(forecastDouble(curveOf(() => 0))).toBe(1);
  });
});

describe('gradeOf', () => {
  test.each([
    [4999, 1, 1, 'not-enough-text'],
    [5000, 0.97, 0.9, 'strong'],
    [5000, 0.9699, 1, 'usable'],
    [5000, 0.99, 0.8999, 'usable'],
    [5000, 0.9, 0.85, 'usable'],
    [5000, 0.8999, 1, 'draft'],
    [5000, 1, 0.8499, 'draft'],
  ])('%i words, %f recognised, %f of typos caught: %s', (textWords, value, typosCaught, grade) => {
    expect(gradeOf({ textWords, running: { value, low: 0, high: 1 }, typosCaught })).toBe(grade);
  });

  test('never contradicts the numbers as people read them', () => {
    expect([0, 0.004, 0.5, 0.934, 0.936, 0.9999, 1].map(inHundred)).toEqual([0, 0, 50, 93, 94, 99, 100]);
    const shares = Array.from({ length: 401 }, (_, index) => (9600 + index) / 10_000).concat(Array.from({ length: 1200 }, (_, index) => (8300 + index) / 10_000));
    for (const share of shares) {
      const says = (known: number, noticed: number) => [inHundred(known) >= 97 && inHundred(noticed) >= 90, inHundred(known) >= 90 && inHundred(noticed) >= 85];
      const grade = (known: number, noticed: number) => gradeOf({ textWords: 5000, running: { value: known, low: 0, high: 1 }, typosCaught: noticed });
      for (const [known, noticed] of [[share, 1], [1, share]] as const) {
        const [strong, usable] = says(known, noticed);
        expect(grade(known, noticed), `${known} and ${noticed}`).toBe(strong ? 'strong' : usable ? 'usable' : 'draft');
      }
    }
  });
});
