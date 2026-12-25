import { settlingFor, type Decision, type Project, type Verdict } from '@spellseed/core';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { correcting, deciding, forgetting } from '../src/screens/project/words/answers.ts';
import { chosenIn, everythingIn, NOTHING, selectionIn, type Found, type Selection } from '../src/screens/project/words/selection.ts';
import { applyChange } from '../src/state/change.ts';
import { createViews } from '../src/worker/view.ts';
import { wordRows, wordsFound, type RowQuery } from '../src/worker/word-rows.ts';
import { no, projectWith, source, yes } from './helpers.ts';

const view = createViews();
const ALL: RowQuery = { search: '', standing: 'all', order: 'often', visit: 100 };
const OPEN: RowQuery = { ...ALL, standing: 'open' };

const start = projectWith([source('a', 'ní aja ní aja ní ẹran ní ilé ní iná ní kano ní kano ní Kano ní omi')], {
  decisions: new Map([['Kano', yes('Kano')], ['bàtà', yes('bàtà')], ['iná', no('iná')]]),
  review: { ...projectWith().review, autoAccept: false },
});
const look = (project: Project, asked: RowQuery, selection = NOTHING, from = 0, count = 100): Found => ({
  about: project, asked, ...wordRows(project, view(project), asked, from, count, chosenIn(selection)),
});
const answered = (project: Project, word: string, verdict: Verdict | null): Project => {
  const asked = { word, settling: settlingFor(word, view(project).lexicon, project.language.casing) };
  return applyChange(project, { decisions: verdict ? deciding(project, [asked], { verdict }) : forgetting(project, [asked]) }).project;
};

/** What somebody sees and gets: the ticked boxes, the number on the buttons, and the words that these change. */
function seen(project: Project, asked: RowQuery, selection: Selection, found = look(project, asked, selection)) {
  const { isTicked, count, isEverything, words } = selectionIn(found, selection);
  return {
    boxes: look(project, asked).rows.filter(isTicked).map(({ word }) => word).sort(), count, isEverything,
    words: words(selection.all ? wordsFound(project, view(project), asked) : []).map(({ word }) => word).sort(),
  };
}
const tick = (project: Project, asked: RowQuery, selection: Selection, word: string): Selection => {
  const found = look(project, asked, selection);
  return selectionIn(found, selection).toggle(found.rows.find((row) => row.word === word)!);
};
const everything = (asked: RowQuery): Selection => everythingIn(look(start, asked));

describe('the words that are ticked', () => {
  it('are all that were asked for but one that was unticked, also when that one gets its answer', () => {
    expect(seen(start, OPEN, everything(OPEN))).toMatchObject({ count: 6, isEverything: true });
    const without = tick(start, OPEN, everything(OPEN), 'omi');
    const others = ['aja', 'ilé', 'kano', 'ní', 'ẹran'];
    expect(seen(start, OPEN, without)).toEqual({ boxes: others, words: others, count: 5, isEverything: false });
    // Its row stays in the list. All that are left to ask for are ticked.
    expect(seen(answered(start, 'omi', 'no'), OPEN, without)).toEqual({ boxes: others, words: others, count: 5, isEverything: true });
    expect(look(answered(start, 'omi', 'no'), OPEN)).toMatchObject({ total: 6, fitting: 5 });
    // In the list of all words its answer is no reason to tick it again either.
    const all = tick(start, ALL, everything(ALL), 'omi');
    const { boxes, words, count, isEverything } = seen(answered(start, 'omi', 'no'), ALL, all);
    expect(boxes).not.toContain('omi');
    expect([words, count, isEverything]).toEqual([boxes, 8, false]);
  });

  it('are not those that got an answer, unless somebody ticks them again', () => {
    expect(seen(start, OPEN, everything(OPEN)).count).toBe(6);
    const later = answered(start, 'omi', 'later');
    expect(seen(later, OPEN, everything(OPEN))).toMatchObject({ count: 5, isEverything: true });
    const again = tick(later, OPEN, everything(OPEN), 'omi');
    expect(seen(later, OPEN, again)).toMatchObject({ count: 6, isEverything: true });
    // Nothing that was asked for is left once all have their answer.
    const done = ['aja', 'ilé', 'kano', 'ní', 'omi', 'ẹran'].reduce((project, word) => answered(project, word, 'no'), start);
    expect(seen(done, OPEN, NOTHING)).toEqual({ boxes: [], words: [], count: 0, isEverything: true });
    expect(seen(done, OPEN, tick(done, OPEN, NOTHING, 'aja'))).toMatchObject({ boxes: ['aja'], count: 1 });
  });

  it('are not the row of a word that was only there because somebody added it, once that is taken back', () => {
    const { boxes, count } = seen(start, ALL, everything(ALL));
    expect([boxes.includes('bàtà'), count]).toEqual([true, 9]);
    const without = answered(start, 'bàtà', null);
    const after = seen(without, ALL, everything(ALL));
    expect([after.boxes.includes('bàtà'), after.count, after.words.length]).toEqual([false, 8, 8]);
    expect(look(without, ALL)).toMatchObject({ total: 9, fitting: 8 });
  });

  it('are only those of the list in which they were ticked', () => {
    const selection = tick(start, OPEN, NOTHING, 'aja');
    expect(seen(start, OPEN, selection)).toMatchObject({ boxes: ['aja'], count: 1 });
    expect(seen(start, { ...OPEN, order: 'alphabet' }, selection)).toMatchObject({ boxes: ['aja'], count: 1 });
    for (const other of [ALL, { ...OPEN, search: 'a' }]) {
      expect(seen(start, other, selection)).toMatchObject({ boxes: [], count: 0 });
      expect(seen(start, other, everything(OPEN))).toMatchObject({ boxes: [], count: 0 });
    }
  });

  it('stay ticked in a list that is put together anew, but for those that are missing in it', () => {
    const carry = (project: Project, asked: RowQuery, selection: Selection) => {
      const { boxes, words, count } = seen(project, asked, selection);
      expect([words, count]).toEqual([boxes, boxes.length]);
      return boxes;
    };
    const sorted = (asked: RowQuery): RowQuery => ({ ...asked, order: 'alphabet' });
    const two = tick(start, OPEN, tick(start, OPEN, NOTHING, 'aja'), 'omi');
    // Its row is there as long as nobody asks for another order.
    const kept = answered(start, 'omi', 'no');
    expect(carry(kept, OPEN, two)).toEqual(['aja', 'omi']);
    expect(carry(kept, sorted(OPEN), two)).toEqual(['aja']);
    // As they were left when they are back.
    expect(carry(start, sorted(OPEN), two)).toEqual(['aja', 'omi']);
    const without = tick(start, OPEN, everything(OPEN), 'omi');
    expect(carry(kept, sorted(OPEN), without)).toEqual(['aja', 'ilé', 'kano', 'ní', 'ẹran']);
    expect(carry(start, sorted(OPEN), without)).toEqual(['aja', 'ilé', 'kano', 'ní', 'ẹran']);
  });

  it('are not the row of a decision that was taken back, once the list is put together anew', () => {
    const carry = (project: Project, selection: Selection) => seen(project, ALL, selection).words;
    let three = NOTHING;
    for (const word of ['Kano', 'bàtà', 'ilé']) three = tick(start, ALL, three, word);
    const without = answered(answered(start, 'Kano', null), 'bàtà', null);
    expect(carry(without, three)).toEqual(['Kano', 'bàtà', 'ilé']);
    // A correction brings a word that the list lacks.
    const [aja] = look(without, ALL).rows.filter(({ word }) => word === 'aja');
    const corrected = applyChange(without, { decisions: correcting(without, aja!, 'ajá', {}) }).project;
    expect(carry(corrected, three)).toEqual(['ilé']);
  });

  it('are not those that the rule has moved elsewhere, wherever their rows are', () => {
    const many = Array.from({ length: 40 }, (_, index) => `w${'abcdefghij'[index % 10]}${'klmn'[Math.floor(index / 10)]}`);
    const project = projectWith([source('a', ['ní ní', ...many].join(' '))], { review: start.review });
    const two = tick(project, OPEN, tick(project, OPEN, NOTHING, 'ní'), 'wak');
    const ruled = { ...project, review: { ...project.review, autoAccept: true, autoMinCount: 2 } };
    const at = (asked: RowQuery, from: number) => {
      const { words, count } = seen(ruled, asked, two, look(ruled, asked, two, from, 5));
      expect(count).toBe(words.length);
      return words;
    };
    // Its row stays until the list is put together anew.
    for (const from of [0, 30]) expect(at(OPEN, from)).toEqual(['ní', 'wak']);
    for (const from of [0, 30]) expect(at({ ...OPEN, order: 'alphabet' }, from)).toEqual(['wak']);
  });

  it('are as many as the buttons say, and just those that the buttons change, whatever happened before', async () => {
    // Few of them, so that something happens to those that are ticked.
    const word = fc.nat({ max: 3 });
    const act = fc.oneof(
      fc.constant({ act: 'all' as const }),
      fc.record({ act: fc.constant('sort' as const), order: fc.constantFrom<RowQuery['order']>('often', 'alphabet', 'odd') }),
      fc.record({ act: fc.constant('correct' as const), at: word, fix: fc.constantFrom('ajá', 'ìná', 'bàtà', 'Kano', 'omi') }),
      fc.record({ act: fc.constant('tick' as const), at: word }),
      fc.record({ act: fc.constant('answer' as const), at: word, verdict: fc.constantFrom<Verdict | null>('yes', 'no', 'later', null) }),
      fc.record({ act: fc.constant('rule' as const), autoAccept: fc.boolean(), autoMinCount: fc.integer({ min: 1, max: 4 }) }),
    );
    // With the rows that are in sight.
    const step = fc.tuple(act, fc.nat({ max: 6 }), fc.integer({ min: 1, max: 6 }));
    let visit = 200;
    await fc.assert(
      fc.property(fc.constantFrom<RowQuery['standing']>('all', 'open', 'open', 'auto', 'no', 'yes'), fc.array(step, { maxLength: 12, size: 'max' }), (standing, steps) => {
        let asked = { ...ALL, standing, visit: visit++ };
        let project = start;
        let selection = NOTHING;
        const check = (found: Found) => {
          const { boxes, words, count, isEverything } = seen(project, asked, selection, found);
          expect(words).toEqual(boxes);
          expect(count).toBe(boxes.length);
          const fitting = wordsFound(project, view(project), asked);
          expect(isEverything).toBe(fitting.every(({ word: each }) => boxes.includes(each)));
        };
        for (const [each, from, size] of steps) {
          const before = look(project, asked, selection, from, size);
          const { rows } = look(project, asked);
          if (each.act === 'sort') asked = { ...asked, order: each.order, visit: visit++ };
          else if (each.act === 'rule') {
            const { autoAccept, autoMinCount } = each;
            project = { ...project, review: { ...project.review, autoAccept, autoMinCount } };
          } else if (rows.length === 0) continue;
          else if (each.act === 'all') selection = everythingIn(before);
          else if (each.act === 'tick') {
            const { rows: inSight } = before;
            if (inSight.length === 0) continue;
            selection = selectionIn(before, selection).toggle(inSight[each.at % inSight.length]!);
            // The worker has not been asked about it yet.
            check(before);
          } else {
            const row = rows[each.at % rows.length]!;
            if (each.act === 'answer') {
              const decisions = each.verdict ? deciding(project, [row], { verdict: each.verdict }) : forgetting(project, [row]);
              project = applyChange(project, { decisions }).project;
            } else if (row.word !== each.fix) project = applyChange(project, { decisions: correcting(project, row, each.fix, {}) }).project;
          }
          check(look(project, asked, selection, from, size));
        }
      }),
      { numRuns: 500 },
    );
  });

  it('are counted right when their rows are far out of sight', () => {
    const words = Array.from({ length: 40 }, (_, index) => `w${'abcdefghij'[index % 10]}${'klmn'[Math.floor(index / 10)]}`);
    const decisions = new Map<string, Decision>();
    const many = projectWith([source('a', words.join(' '))], { decisions, review: start.review });
    const first = look(many, OPEN);
    const [one, two] = first.rows as [Found['rows'][number], Found['rows'][number]];
    let selection = selectionIn(first, everythingIn(first)).toggle(one);
    selection = selectionIn(first, selection).toggle(two);
    const project = { ...many, decisions: new Map([[one.word, no(one.word)]]) };
    const count = (at: Project, from: number) => selectionIn(look(at, OPEN, selection, from, 5), selection).count;
    expect([count(many, 0), count(many, 30), count(project, 0), count(project, 30)]).toEqual([38, 38, 38, 38]);
  });
});
