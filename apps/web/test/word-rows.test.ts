import type { Decision, Project } from '@spellseed/core';
import { describe, expect, it } from 'vitest';
import { isGone } from '../src/screens/project/words/selection.ts';
import { sinceThen } from '../src/screens/project/words/WordList.tsx';
import { createViews } from '../src/worker/view.ts';
import { wordRows, wordsFound, type RowQuery } from '../src/worker/word-rows.ts';
import { no, projectWith, source, yes } from './helpers.ts';

const view = createViews();
const project = projectWith(
  [source('a', 'ilé ilé ilé ilé ọmọ ọmọ ọmọ Ọ̀ṣun ọja ile zebra ilé-ọmọ')],
  { decisions: new Map([['ile', { ...no('ile'), fix: 'ilé' }], ['zebra', { word: 'zebra', verdict: 'later' }], ['bàtà', yes('bàtà')]]) },
);
const ALL: RowQuery = { search: '', standing: 'all', order: 'often', visit: 0 };
const ask = (query: Partial<RowQuery>, from = 0, count = 100) => wordRows(project, view(project), { ...ALL, ...query }, from, count);
const words = (query: Partial<RowQuery>) => ask(query).rows.map(({ word }) => word);

describe('the list of words', () => {
  it('has each word with its count and where it stands, those added by hand at the end', () => {
    const { rows, total, standings } = ask({});
    expect(total).toBe(8);
    expect(rows[0]).toEqual({ word: 'ilé', settling: ['ilé'], count: 4, standing: 'auto' });
    expect(rows.at(-1)).toEqual({ word: 'bàtà', settling: ['bàtà'], count: 0, standing: 'yes', apart: 'word' });
    expect(rows.find(({ word }) => word === 'ile')).toEqual({ word: 'ile', settling: ['ile'], count: 1, standing: 'no', fix: 'ilé' });
    expect(rows.find(({ word }) => word === 'ilé-ọmọ')?.standing).toBe('parts');
    expect(Object.values(standings).reduce((a, b) => a + b)).toBe(total);
    expect(standings).toMatchObject({ yes: 1, no: 1, later: 1, parts: 1 });
  });

  it('finds words without their accents, and only the accents that were typed', () => {
    expect(words({ search: 'ile' })).toEqual(['ilé', 'ile', 'ilé-ọmọ']);
    expect(words({ search: ' ILÉ ' })).toEqual(['ilé', 'ilé-ọmọ']);
    expect(words({ search: 'osun' })).toEqual(['Ọ̀ṣun']);
    expect(words({ search: 'bat' })).toEqual(['bàtà']);
  });

  it('shows one kind of word', () => {
    expect(words({ standing: 'no' })).toEqual(['ile']);
    expect(words({ standing: 'yes' })).toEqual(['bàtà']);
    expect(words({ standing: 'later', search: 'x' })).toEqual([]);
  });

  it('sorts by the alphabet with the words added by hand among the others', () => {
    const sorted = words({ order: 'alphabet' });
    expect(sorted[0]).toBe('bàtà');
    expect(sorted.at(-1)).toBe('zebra');
    expect(sorted).toHaveLength(8);
  });

  it('gives a stretch, and all words when they are to be changed together', () => {
    const { rows, from, total } = ask({}, 2, 3);
    expect([rows.length, from, total]).toEqual([3, 2, 8]);
    expect(rows).toEqual(ask({}).rows.slice(2, 5));
    expect(wordsFound(project, view(project), { ...ALL, search: 'ile' }).map(({ word }) => word)).toEqual(words({ search: 'ile' }));
  });

  it('follows a decision', () => {
    const next = { ...project, decisions: new Map([...project.decisions, ['ọja', yes('ọja')]]) };
    const { rows } = wordRows(next, view(next), { ...ALL, standing: 'yes' }, 0, 10);
    expect(rows.map(({ word }) => word)).toEqual(['ọja', 'bàtà']);
  });

  it('stays as it is while somebody answers in it, and is another one for the next visit', () => {
    const open: RowQuery = { ...ALL, standing: 'open', visit: 7 };
    const look = (at: Project, query = open) => {
      const { rows, total, fitting } = wordRows(at, view(at), query, 0, 100);
      return { rows: rows.map(({ word, standing }) => `${word} ${standing}`), total, fitting };
    };
    const answer = (word: string) => ({ ...project, decisions: new Map([...project.decisions, [word, yes(word)]]) });
    expect(look(project)).toEqual({ rows: ['ọja open', 'Ọ̀ṣun open'], total: 2, fitting: 2 });
    const answered = answer('ọja');
    expect(look(answered)).toEqual({ rows: ['ọja yes', 'Ọ̀ṣun open'], total: 2, fitting: 1 });
    // What "all" means are only those that still fit.
    expect(wordsFound(answered, view(answered), open).map(({ word }) => word)).toEqual(['Ọ̀ṣun']);
    expect(look(project)).toEqual({ rows: ['ọja open', 'Ọ̀ṣun open'], total: 2, fitting: 2 });
    expect(look(answered, { ...open, visit: 8 })).toEqual({ rows: ['Ọ̀ṣun open'], total: 1, fitting: 1 });
    // A word that is not in it yet has to be seen.
    expect(look(answered, { ...open, standing: 'all' }).total).toBe(8);
    expect(look(answer('ìyá'), { ...open, standing: 'all' })).toMatchObject({ total: 9, fitting: 9 });
  });

  it('says what has become of the words that the question names, wherever their rows are', () => {
    const open: RowQuery = { ...ALL, standing: 'open', visit: 20 };
    const placesIn = (at: Project, query = open) =>
      Object.fromEntries(wordRows(at, view(at), query, 1, 1, ['ọja', 'Ọ̀ṣun', 'ilé', 'bàtà', 'nowhere']).chosen);
    const others = { ilé: 'missing', bàtà: 'missing', nowhere: 'missing' };
    expect(placesIn(project)).toEqual({ ọja: 'fits', Ọ̀ṣun: 'fits', ...others });
    const answered = { ...project, decisions: new Map([...project.decisions, ['ọja', yes('ọja')]]) };
    expect(placesIn(answered)).toEqual({ ọja: 'stays', Ọ̀ṣun: 'fits', ...others });
    expect(placesIn(answered, { ...open, visit: 21 })).toEqual({ ọja: 'missing', Ọ̀ṣun: 'fits', ...others });
    expect(placesIn(answered, { ...open, standing: 'yes' })).toEqual({ ọja: 'fits', Ọ̀ṣun: 'missing', ...others, bàtà: 'fits' });
  });

  it('has a name that is in beside its small letters that are out, and shows what somebody said yes to', () => {
    const rule = { ...project.review, autoAccept: false };
    const named = projectWith([source('a', 'ní kano ní kano Kano ní Rose ní Rose rose')], {
      decisions: new Map([['Kano', yes('Kano')], ['kano', no('kano')], ['Rose', yes('Rose')]]), review: rule,
    });
    const { rows, standings } = wordRows(named, view(named), { ...ALL, order: 'alphabet' }, 0, 10);
    expect(rows.map(({ word, as, count, standing }) => [as ?? word, count, standing])).toEqual([
      ['kano', 3, 'no'], ['Kano', 1, 'yes'], ['ní', 4, 'open'], ['Rose', 3, 'yes'],
    ]);
    expect(standings).toMatchObject({ yes: 2, no: 1, open: 1 });
  });

  it('says which rows are only left of a decision that was taken back', () => {
    const start = projectWith([source('a', 'ní kano ní kano ní Kano')], { decisions: new Map([['Kano', yes('Kano')], ['bàtà', yes('bàtà')]]) });
    const look = (...decisions: Decision[]) => {
      const project = { ...start, decisions: new Map(decisions.map((decision) => [decision.word, decision])) };
      const { rows, fitting } = wordRows(project, view(project), { ...ALL, visit: 9 }, 0, 10);
      return [fitting, ...rows.filter((row) => isGone(row, project)).map(({ word }) => word)];
    };
    expect(look(yes('Kano'), yes('bàtà'))).toEqual([4]);
    expect(look()).toEqual([2, 'bàtà', 'Kano']);
    // Somebody may answer in the row itself.
    expect(look(no('bàtà'), no('Kano'))).toEqual([3, 'Kano']);
    expect(look(yes('Kano'), yes('bàtà'))).toEqual([4]);
  });
});

it('shows an answer in its row at once, before the worker has counted', () => {
  const { rows: [row] } = ask({ search: 'ọja' });
  const later = (decision: Decision) => ({ ...project, decisions: new Map([...project.decisions, [decision.word, decision]]) });
  expect(sinceThen(row!, project, project)).toBe(row);
  expect(sinceThen(row!, project, later(yes('ilẹ̀')))).toBe(row);
  expect(sinceThen(row!, project, later(yes('ọja')))).toEqual({ ...row, standing: 'yes' });
  const refused = later({ ...no('ọja'), fix: 'ọjà' });
  expect(sinceThen(row!, project, refused)).toEqual({ ...row, standing: 'no', fix: 'ọjà' });
  // What stands there without the answer only the worker knows.
  const told = { ...row!, standing: 'no' as const, fix: 'ọjà' };
  expect(sinceThen(told, refused, project)).toBe(told);
  expect(sinceThen(told, refused, later(yes('ọja')))).toEqual({ ...row, standing: 'yes' });
});
