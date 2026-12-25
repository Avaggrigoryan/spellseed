import { createChecker } from '@spellseed/checker';
import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { compileDictionary } from '../../src/hunspell/index.ts';
import { coverageOf, indexRecognition } from '../../src/measure/index.ts';
import { wordStates } from '../../src/review/index.ts';
import type { Decision, Lexicon, Project, Verdict } from '../../src/types.ts';
import { lowerCase, titleCase, upperCase, type Casing } from '../../src/util.ts';
import { decide, lexicon, project } from '../review/helpers.ts';
import { endings } from './helpers.ts';

const lex = lexicon(['ev ev evler evler göl göl göl ev-göl Leyla-göl bad bad x-ev']);
const cover = (p: Project, text = lex) => coverageOf(indexRecognition(p, text), wordStates(p, text, []), p.review.includeOpen);
const known = (p: Project, text = lex) => {
  const marks = cover(p, text).known;
  return text.entries.filter((e) => marks[e.id]).map((e) => e.word);
};

describe('coverageOf', () => {
  test('counts listed words, forms and hyphenated words; refused words are left out', () => {
    const p = project({ decisions: decide('no', 'bad'), patterns: [endings(['ev'], ['ler'])] });
    // göl is accepted automatically; ev and evler come from the pattern.
    expect(known(p)).toEqual(['ev', 'evler', 'göl', 'ev-göl']);
    expect(cover(p).running).toBe(8 / 10);
    expect(cover(p).distinct).toBe(4 / 6);
  });

  test('a piece of a hyphenated word may come from a decision or a pattern without standing alone in the text', () => {
    expect(known(project({ decisions: decide('yes', 'Leyla', 'x', 'ev') }))).toEqual(['ev', 'göl', 'ev-göl', 'Leyla-göl', 'x-ev']);
    const text = lexicon(['dağ dağ dağ dağ-evler']);
    expect(known(project({ patterns: [endings(['ev'], ['ler'])] }), text)).toEqual(['dağ', 'dağ-evler']);
  });

  test('a hyphenated word that was refused stays out although its pieces are known', () => {
    const p = project({ decisions: [...decide('yes', 'ev', 'göl'), ...decide('no', 'ev-göl')] });
    expect(known(p)).toEqual(['ev', 'göl']);
    expect(cover(p).distinct).toBe(2 / 6);
  });

  test('takes over what patterns make, and nothing else, from the time before a decision', () => {
    const before = project({ patterns: [endings(['ev'], ['ler'])], review: { autoAccept: false } });
    const after = { ...before, decisions: new Map(decide('yes', 'göl').map((d) => [d.word, d])) };
    const first = indexRecognition(before, lex);
    const second = indexRecognition(after, lex, first);
    expect(second.fixed).toBe(first.fixed);
    const same = (p: Project, text: Lexicon) => {
      const [taken, fresh] = [indexRecognition(p, text, second), indexRecognition(p, text)];
      expect(taken.parts).toEqual(fresh.parts);
      const states = wordStates(p, text, []);
      expect(coverageOf(taken, states)).toEqual(coverageOf(fresh, states));
    };
    same(after, lex);
    // Other patterns, another text: nothing to take over.
    same({ ...after, patterns: [endings(['göl'], ['ler'])] }, lex);
    same(after, lexicon(['göl evler']));
  });

  test('Hunspell splits full capitals only after making them small', () => {
    const text = lexicon(['EV-GÖL VAN-GÖL göl']);
    expect(known(project({ decisions: decide('yes', 'EV', 'Van', 'göl') }), text)).toEqual(['van-göl', 'göl']);
  });

  test('a piece has to fit in its capitals too', () => {
    const text = lexicon(['orada Van orada Van-göl van-göl göl']);
    expect(known(project({ decisions: decide('yes', 'Van', 'göl') }), text)).toEqual(['Van', 'göl']);
  });

  test('a form of a name covers a word that is mostly written with a capital', () => {
    const p = project({ patterns: [endings(['Van'], ['da'])], review: { autoAccept: false } });
    expect(known(p, lexicon(['orada Vanda orada Vanda vanda']))).toEqual(['vanda']);
    expect(known(p, lexicon(['orada vanda vanda Vanda']))).toEqual([]);
  });

  test.each<[Casing, string[], string[]]>([
    ['default', ['ev', 'Ev', 'EV', 'evler', 'Evler', 'van', 'Van', 'vanlar', 'Vanlar', 'göl', 'ev-göl', 'Van-göl', 'evler-van', 'EV-GÖL', "van'da"], ['ev', 'Van', 'göl']],
    ['turkic', ['izmir', 'İzmir', 'İZMİR', "İzmir'da", 'ışık', 'Işık', 'IŞIK', 'ışıklar', 'IŞIKLAR', 'ışık-izmir', 'Işık-izmir', 'IŞIK-İZMİR'], ['İzmir', 'ışık']],
    // Words that a newspaper has in its headlines.
    ['default', ['mcdonald', 'McDonald', 'MCDONALD', 'GÖL', 'göl', 'MCDONALD-GÖL', 'McDonald-göl', 'mcdonald-göl'], ['göl']],
    ['none', ['सफल', 'सफलler', 'घर', 'घर-सफल', 'घरlar-सफल', "घर'da"], ['सफल', 'घर']],
  ])('says the same as the finished dictionary (%s)', async (casing, words, bases) => {
    const spelling = fc.constantFrom(...words);
    const verdict = fc.constantFrom<Verdict>('yes', 'no', 'later');
    await fc.assert(
      fc.property(
        fc.array(spelling, { minLength: 1, maxLength: 25 }),
        // One decision per word, as review asks: not "ev" accepted and "EV" refused.
        fc.uniqueArray(fc.tuple(spelling, verdict), { maxLength: 5, selector: ([word]) => lowerCase(word, casing) }),
        fc.subarray(bases),
        fc.record({ autoAccept: fc.boolean(), includeOpen: fc.boolean() }),
        fc.boolean(),
        (said, verdicts, members, review, splitAtHyphen) => {
          const text = lexicon([said], casing);
          const p = project({
            decisions: verdicts.map(([word, v]) => ({ word, verdict: v })),
            patterns: members.length ? [endings(members, ['ler', 'lar', "'da"])] : [],
            review,
            language: { splitAtHyphen, casing },
          });
          const states = wordStates(p, text, []);
          const { aff, dic } = compileDictionary(p, text, states);
          const { check } = createChecker(aff, dic);
          const marks = cover(p, text).known;
          for (const e of text.entries) {
            // Judged by the way most of its occurrences are written, which is what the project counts.
            const half = e.count / 2;
            const usual = e.lower > half ? e.key : e.title > half ? titleCase(e.key, casing) : e.upper > half ? upperCase(e.key, casing) : null;
            if (usual) expect([usual, marks[e.id] === 1]).toEqual([usual, check(usual)]);
            if (usual && states[e.id] === 'no') expect([usual, check(usual)]).toEqual([usual, false]);
          }
        },
      ),
      { numRuns: 500 },
    );
  });

  test('a name counts where the texts have it, whatever becomes of its small letters', () => {
    const text = lexicon(['in lagos in lagos in lagos in Lagos']);
    const running = (...decisions: Decision[]) => cover(project({ decisions, review: { autoAccept: false } }), text).running;
    const [inside, name, refused] = [...decide('yes', 'in', 'Lagos'), ...decide('no', 'lagos')] as [Decision, Decision, Decision];
    expect(running(inside)).toBe(4 / 8);
    expect(running(inside, name)).toBe(5 / 8);
    // What was refused is left out, and only that.
    expect(running(inside, refused)).toBe(4 / 4);
    expect(running(name, refused)).toBe(1 / 5);
  });

  test('a word in all kinds of capitals counts as often as the finished dictionary lets it pass', async () => {
    const spelling = fc.constantFrom('lagos', 'Lagos', 'LAGOS', 'laGos');
    const verdict = fc.constantFrom<Verdict>('yes', 'no', 'later');
    await fc.assert(
      fc.property(
        fc.array(spelling, { minLength: 1, maxLength: 12 }),
        fc.uniqueArray(fc.record({ word: spelling, verdict }), { maxLength: 4, selector: ({ word }) => word }),
        (said, decisions) => {
          const text = lexicon([said]);
          const p = project({ decisions, review: { autoAccept: false } });
          const states = wordStates(p, text, []);
          const { aff, dic } = compileDictionary(p, text, states);
          const passing = said.filter(createChecker(aff, dic).check).length;
          const { running, known: [isKnown] } = cover(p, text);
          // A yes to the way at least half of the places have it settles the word, and the others are taken for slips.
          if (isKnown) expect([states, passing >= said.length / 2]).toEqual([['yes'], true]);
          else expect(running).toBe(states[0] === 'no' ? Math.sign(passing) : passing / said.length);
        },
      ),
      { numRuns: 500 },
    );
  });

  test('nothing at all', () => {
    expect(cover(project(), lexicon([]))).toMatchObject({ running: 0, distinct: 0 });
  });
});
