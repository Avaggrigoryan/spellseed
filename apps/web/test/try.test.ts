import { newSource, type Decision, type Project, type ReportCard } from '@spellseed/core';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { curvePoints, scaleFor } from '../src/screens/project/try/numbers.ts';
import { tryCalls } from '../src/worker/calls/try.ts';
import type { Context } from '../src/worker/context.ts';
import { createViews } from '../src/worker/view.ts';
import { no, projectWith, YORUBA, yes } from './helpers.ts';

const decided = (...decisions: Decision[]) => new Map(decisions.map((decision) => [decision.word, decision]));
const text = (id: string, words: string) => ({ ...newSource({ title: id, text: words }, YORUBA), id });

/** One worker, asked about one project after the other. */
function workerFor() {
  const views = createViews();
  return (project: Project): Context => ({ project, view: views(project), progress: async () => {} });
}

describe('checking words', () => {
  it('asks real Hunspell about the dictionary as it is now', async () => {
    const context = workerFor();
    const project = projectWith([text('a', 'Ilé wa dára. Ilé náà tóbi.')], { decisions: decided(yes('ilé'), yes('dára')) });
    const words = ['ilé', 'Ilé', 'ILÉ', 'dára', 'tóbi', 'ile', '1914'];
    expect(await tryCalls.checkWords(context(project), { words })).toEqual([true, true, true, true, false, false, true]);
    const more = { ...project, decisions: decided(yes('ilé'), no('dára'), yes('tóbi')) };
    expect(await tryCalls.checkWords(context(more), { words })).toEqual([true, true, true, false, true, false, true]);
  });

  it('opens the dictionary once for as long as it stays the same', async () => {
    const context = workerFor();
    const project = projectWith([text('a', 'ilé')], { decisions: decided(yes('ilé')) });
    const { view } = context(project);
    const { compiled } = view;
    const report = { textWords: 1 } as ReportCard;
    expect(context({ ...project, report }).view.compiled).toBe(compiled);
    expect(context({ ...project, decisions: decided(yes('ile')) }).view.compiled).not.toBe(compiled);
  });
});

describe('looking a word up', () => {
  const project = projectWith([text('a', 'Ìbàdàn ni ilé wa. Mo rí Ìbàdàn. Ìbàdàn dára. Ilé náà.')], { decisions: decided(yes('ilé'), yes('dára'), no('wa')) });
  const lookUp = (word: string, sentenceStart = false) => tryCalls.lookUp(workerFor()(project), { word, sentenceStart });

  it('brings words from the list that look like it', async () => {
    expect((await lookUp('ile')).similar).toContain('ilé');
    expect((await lookUp('dáara')).similar).toContain('dára');
    expect((await lookUp('xyzxyz')).similar).toEqual([]);
  });

  it.each([
    ['ọjà', false, ['ọjà']],
    // At the start of a sentence every word has a capital, in the middle it is probably a name.
    ['Ọjà', true, ['ọjà', 'Ọjà']],
    ['Ọjà', false, ['Ọjà', 'ọjà']],
    ['ỌJÀ', false, ['ọjà', 'ỌJÀ', 'Ọjà']],
    // The texts know that this one is always written so.
    ['Ìbàdàn', true, ['Ìbàdàn', 'ìbàdàn']],
    ['ÌBÀDÀN', false, ['Ìbàdàn', 'ÌBÀDÀN', 'ìbàdàn']],
  ])('offers the likely spelling of %s first (start of a sentence: %s)', async (word, sentenceStart, spellings) => {
    expect((await lookUp(word, sentenceStart)).spellings).toEqual(spellings);
  });

  it('offers a word with capitals inside as it is, and with a small letter first only where the texts have such words', async () => {
    const offered = async (texts: string, word: string, sentenceStart: boolean) =>
      (await tryCalls.lookUp(workerFor()(projectWith([text('a', texts)])), { word, sentenceStart })).spellings;
    for (const isAtStart of [true, false]) {
      expect(await offered('Ilé wa dára. McDonald ni.', 'WhatsApp', isAtStart)).toEqual(['WhatsApp']);
      // Nobody can tell from small letters where the capitals were.
      expect(await offered('Mo ní whatsapp.', 'WhatsApp', isAtStart)).toEqual(['WhatsApp']);
      expect(await offered('Ngikhuluma isiZulu.', 'IsiZulu', isAtStart)).toEqual(['isiZulu', 'IsiZulu']);
    }
    expect(await offered('Ngikhuluma isiZulu.', 'UThandi', true)).toEqual(['UThandi', 'uThandi']);
    expect(await offered('Ngikhuluma isiZulu.', 'UThandi', false)).toEqual(['UThandi']);
    expect(await offered('Ngikhuluma isiZulu.', 'uThandi', true)).toEqual(['uThandi']);
  });

  it('offers only spellings that make the word pass', async () => {
    const words = ['Ọjà', 'ỌJÀ', 'ọjà', 'ọJà', 'Foo-bar', 'McỌjà'];
    for (const word of words) {
      const { spellings } = await lookUp(word);
      for (const spelling of spellings) {
        const added = { ...project, decisions: decided(yes(spelling)) };
        expect(await tryCalls.checkWords(workerFor()(added), { words: [word] }), `${word} with ${spelling}`).toEqual([true]);
      }
      expect(spellings.length).toBeGreaterThan(0);
    }
  });

  it('remembers a no, whatever the capitals', async () => {
    expect((await lookUp('wa')).refused).toBe(true);
    expect((await lookUp('Wa')).refused).toBe(true);
    expect((await lookUp('wá')).refused).toBe(false);
    const capital = { ...project, decisions: decided(no('Lagso'), yes('WhatsApp'), no('whatsapp')) };
    const isRefused = async (word: string) => (await tryCalls.lookUp(workerFor()(capital), { word, sentenceStart: false })).refused;
    for (const word of ['Lagso', 'lagso', 'LAGSO', 'whatsapp', 'Whatsapp']) expect(await isRefused(word), word).toBe(true);
    expect(await isRefused('WhatsApp')).toBe(false);
  });

  it('offers nothing for what Hunspell cannot store', async () => {
    // 100 letters of three bytes each, one byte over the limit.
    expect(await lookUp('ọ'.repeat(100))).toEqual({ similar: [], spellings: [], refused: false });
    expect((await lookUp('ọ'.repeat(99))).spellings).toHaveLength(1);
  });
});

describe('measuring', () => {
  it('works in steps that tell how far it has come, and keeps to a report that is still true', async () => {
    const context = workerFor();
    const project = projectWith([text('a', 'ilé wa dára '.repeat(40))], { decisions: decided(yes('ilé'), yes('wa'), yes('dára')) });
    const steps: [number, number][] = [];
    const report = await tryCalls.measure({ ...context(project), progress: async (done, total) => void steps.push([done, total]) });
    expect(report).toMatchObject({ grade: 'not-enough-text', textWords: 120, running: { value: 1 } });
    expect(steps).toEqual([[0, 4], [1, 4], [2, 4], [3, 4]]);
    const stored = { ...report!, textWords: 7 };
    expect(await tryCalls.measure(context({ ...project, report: stored }))).toBe(stored);
  });

  it('has nothing to say without running text', async () => {
    const project = projectWith([], { sharedCounts: new Map([['ilé', 3]]) });
    expect(await tryCalls.measure(workerFor()(project))).toBeNull();
  });
});

describe('the numbers on the screen', () => {
  it('puts the estimate at twice the words', () => {
    const report = { curve: [{ words: 100, running: 0.5 }, { words: 800, running: 0.8 }], forecastDouble: 0.9 } as ReportCard;
    expect(curvePoints(report)).toEqual([
      { words: 100, share: 0.5, isForecast: false }, { words: 800, share: 0.8, isForecast: false }, { words: 1600, share: 0.9, isForecast: true },
    ]);
    expect(curvePoints({ ...report, forecastDouble: null })).toHaveLength(2);
    expect(curvePoints({ ...report, curve: [] })).toEqual([]);
  });

  it('draws every point inside, between a few round numbers', async () => {
    const share = fc.double({ min: 0, max: 1, noNaN: true });
    await fc.assert(fc.property(fc.array(fc.record({ words: fc.integer({ min: 1, max: 1e7 }), share }), { minLength: 1, maxLength: 6 }), (raw) => {
      const points = raw.map((point) => ({ ...point, isForecast: false }));
      const { lines, x, y } = scaleFor(points);
      expect(lines.length).toBeGreaterThanOrEqual(2);
      expect(lines.length).toBeLessThanOrEqual(7);
      expect(lines.at(-1)).toBe(1);
      expect([y(1), Math.round(y(lines[0]!))]).toEqual([0, 100]);
      for (const point of points) {
        expect(x(point.words)).toBeGreaterThan(0);
        expect(x(point.words)).toBeLessThanOrEqual(100);
        expect(y(point.share)).toBeGreaterThanOrEqual(0);
        expect(y(point.share)).toBeLessThanOrEqual(100.0001);
      }
    }));
  });
});
