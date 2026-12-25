import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { applyChange } from '../src/state/change.ts';
import { overview } from '../src/worker/overview.ts';
import { pageAt, spread } from '../src/worker/passage.ts';
import { createViews } from '../src/worker/view.ts';
import { no, projectWith, source, yes } from './helpers.ts';

const viewOf = createViews();
const ARTICLE = 'Gbogbo ènìyàn ni a bí ní òmìnira; iyì àti ẹ̀tọ́ kọ̀ọ̀kan sì dọ́gba.';

describe('view', () => {
  it('works out again only what a change touches', () => {
    const start = projectWith([source('a', ARTICLE)]);
    const before = viewOf(start);
    const { lexicon, suspicions, states } = before;
    const decided = viewOf(applyChange(start, { decisions: [['iyì', yes('iyì')]] }).project);
    expect(decided.lexicon).toBe(lexicon);
    expect(decided.suspicions).toBe(suspicions);
    expect(decided.states).not.toBe(states);
    const more = viewOf(applyChange(start, { set: { sources: [source('a', 'ilé')] } }).project);
    expect(more.lexicon).not.toBe(lexicon);
  });

  it('does not count the words again for a new title or setting that changes no word', () => {
    const start = projectWith([source('a', `${ARTICLE} iyì-àti`)], { decisions: new Map([['iyì', yes('iyì')], ['àti', yes('àti')]]) });
    const { lexicon, suspicions } = viewOf(start);
    const renamed = viewOf(applyChange(start, { set: { sources: [{ ...structuredClone(start.sources[0]!), title: 'Òfin' }] } }).project);
    expect(renamed.lexicon).toBe(lexicon);
    expect(renamed.lexicon.sources[0]!.title).toBe('Òfin');
    // What does depend on a setting still follows it.
    const byHyphen = (splitAtHyphen: boolean) =>
      viewOf(applyChange(start, { set: { language: { ...start.language, splitAtHyphen } } }).project);
    expect(byHyphen(true).accepts('iyì-àti')).toBe(true);
    const whole = byHyphen(false);
    expect(whole.lexicon).toBe(lexicon);
    expect(whole.suspicions).toBe(suspicions);
    expect(whole.accepts('iyì-àti')).toBe(false);
    expect(whole.compiled.aff).not.toMatch(/^BREAK -$/m);
    const other = viewOf(applyChange(start, { set: { language: { ...start.language, wordChars: "'" } } }).project);
    expect(other.lexicon).not.toBe(lexicon);
    expect(viewOf(applyChange(start, { set: { sources: [] } }).project).lexicon.entries).toEqual([]);
  });

  it('counts what is known, without the refused words', () => {
    const start = projectWith([source('a', 'ọmọ ọmọ ọmọ ọmọ ilé ìyá')], { decisions: new Map([['ilé', yes('ilé')], ['ìyá', no('ìyá')]]) });
    const project = { ...start, review: { ...start.review, autoAccept: false } };
    expect(overview(viewOf(project))).toEqual({
      textWords: 6, distinctWords: 3, known: 1 / 5, states: { yes: 1, no: 1, later: 0, auto: 0, open: 1 },
    });
  });
});

describe('page', () => {
  it('puts the text back together, with every word marked', () => {
    const start = projectWith([source('a', ARTICLE)]);
    const project = applyChange(start, { decisions: ['gbogbo', 'ẹ̀tọ́'].map((word) => [word, yes(word)]) }).project;
    const page = pageAt(project, viewOf(project), 0);
    expect(page.pieces.map(([text]) => text).join('')).toBe(ARTICLE);
    expect(page.pieces.filter(([, known]) => known).map(([text, , word]) => [text, word])).toEqual([['Gbogbo', 'gbogbo'], ['ẹ̀tọ́', 'ẹ̀tọ́']]);
    expect(page).toMatchObject({ pages: 1, source: 'Text a', words: 13, underlined: 11, refused: 0 });
  });

  it('says how many words stay underlined because somebody said no', () => {
    const start = projectWith([source('a', 'ọmọ teh ilé teh')], { decisions: new Map([['ọmọ', yes('ọmọ')], ['teh', no('teh')]]) });
    expect(pageAt(start, viewOf(start), 0)).toMatchObject({ words: 4, underlined: 3, refused: 2 });
  });

  it('underlines a name only where it is written like a common word, once that was refused', () => {
    const project = projectWith([source('a', 'ní lagos ní Lagos ní lagos. LAGOS lagos')], {
      decisions: new Map([['ní', yes('ní')], ['lagos', { ...no('lagos'), fix: 'Lagos' }], ['Lagos', yes('Lagos')]]),
    });
    const { pieces, ...page } = pageAt(project, viewOf(project), 0);
    expect(page).toMatchObject({ words: 8, underlined: 3, refused: 3 });
    expect(pieces.filter(([, known]) => known !== undefined).map(([text, known, word]) => [text, known, word])).toEqual([
      ['ní', true, 'ní'], ['lagos', false, 'lagos'], ['ní', true, 'ní'], ['Lagos', true, 'Lagos'], ['ní', true, 'ní'], ['lagos', false, 'lagos'],
      ['LAGOS', true, 'Lagos'], ['lagos', false, 'lagos'],
    ]);
    // Refused words count neither for nor against the share.
    expect(overview(viewOf(project))).toMatchObject({ known: 1, textWords: 8 });
  });

  it('turns to the page with a certain word', () => {
    const long = Array.from({ length: 400 }, (_, index) => `Ọ̀rọ̀ kan wà níbí ${'abcdefghij'[index % 10]}${'aeiou'[(index / 10) % 5 | 0]}${'klmnprst'[(index / 50) | 0]}.`).join(' ');
    const project = projectWith([source('b', ARTICLE), source('a', long)]);
    const view = viewOf(project);
    for (const entry of view.lexicon.entries) {
      const page = pageAt(project, view, 0, entry.word);
      expect(page.pieces.some(([, , word]) => word === entry.word), entry.word).toBe(true);
      // From there one goes on in the same order.
      expect(pageAt(project, view, page.at)).toEqual(page);
    }
    expect(pageAt(project, view, 1, 'Gbogbo').source).toBe('Text b');
    // A word that only stands in the list: some page is better than none.
    expect(pageAt(project, view, 1, 'xyz')).toEqual(pageAt(project, view, 1));
  });

  it('shows every part of all texts once, one after the other', () => {
    const long = Array.from({ length: 300 }, (_, index) => `Ọ̀rọ̀ kan wà níbí ${'abcdefghij'[index % 10]}${index % 7 ? 'bẹ́' : 'yí'}.`).join(' ');
    const project = projectWith([source('a', long), source('b', ARTICLE), source('c', '1984. — 12:30!')]);
    const view = viewOf(project);
    const { pages } = pageAt(project, view, 0);
    const seen = Array.from({ length: pages }, (_, at) => pageAt(project, view, at));
    expect(seen.map(({ at }) => at)).toEqual([...seen.keys()]);
    expect(new Set(seen.map(({ source }) => source))).toEqual(new Set(['Text a', 'Text b']));
    expect(seen.reduce((sum, { words }) => sum + words, 0)).toBe(view.lexicon.totalTokens);
    // Further on it starts again.
    expect(pageAt(project, view, pages + 2)).toEqual(seen[2]);
  });

  it('has no pages without texts', () => {
    const project = projectWith([], { sharedCounts: new Map([['ilé', 4]]) });
    expect(pageAt(project, viewOf(project), 3)).toEqual({ pages: 0, at: 0, source: '', pieces: [], words: 0, underlined: 0, refused: 0 });
  });

  it('breaks anywhere without losing or cutting a word', async () => {
    const text = fc.array(fc.constantFrom('ọmọ', 'ẹ̀tọ́', '. ', '\n', ' ', '; ', "n'ilé", '“', '𞤀𞤣'), { maxLength: 900 }).map((parts) => parts.join(''));
    await fc.assert(
      fc.property(text, (words) => {
        const project = projectWith([source('a', words)]);
        const view = createViews()(project);
        const { pages } = pageAt(project, view, 0);
        const all = Array.from({ length: pages }, (_, at) => pageAt(project, view, at));
        expect(all.reduce((sum, page) => sum + page.words, 0)).toBe(view.lexicon.totalTokens);
      }),
      { numRuns: 60 },
    );
  });

  it('visits every page before it repeats one', async () => {
    await fc.assert(
      fc.property(fc.integer({ min: 1, max: 400 }), (total) => {
        expect(new Set(Array.from({ length: total }, (_, at) => spread(at, total))).size).toBe(total);
      }),
    );
  });
});
