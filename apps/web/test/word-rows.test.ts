import { describe, expect, it } from 'vitest';
import { createViews } from '../src/worker/view.ts';
import { wordRows, wordsFound, type RowQuery } from '../src/worker/word-rows.ts';
import { no, projectWith, source, yes } from './helpers.ts';

const view = createViews();
const project = projectWith(
  [source('a', 'ilé ilé ilé ilé ọmọ ọmọ ọmọ Ọ̀ṣun ọja ile zebra ilé-ọmọ')],
  { decisions: new Map([['ile', { ...no('ile'), fix: 'ilé' }], ['zebra', { word: 'zebra', verdict: 'later' }], ['bàtà', yes('bàtà')]]) },
);
const ask = (query: Partial<RowQuery>, from = 0, count = 100) =>
  wordRows(project, view(project), { search: '', standing: 'all', order: 'often', ...query }, from, count);
const words = (query: Partial<RowQuery>) => ask(query).rows.map(({ word }) => word);

describe('the list of words', () => {
  it('has each word with its count and where it stands, those added by hand at the end', () => {
    const { rows, total, standings } = ask({});
    expect(total).toBe(8);
    expect(rows[0]).toEqual({ word: 'ilé', count: 4, standing: 'auto' });
    expect(rows.at(-1)).toEqual({ word: 'bàtà', count: 0, standing: 'yes' });
    expect(rows.find(({ word }) => word === 'ile')).toEqual({ word: 'ile', count: 1, standing: 'no', fix: 'ilé' });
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
    expect(wordsFound(project, view(project), { search: 'ile', standing: 'all', order: 'often' })).toEqual(words({ search: 'ile' }));
  });

  it('follows a decision', () => {
    const next = { ...project, decisions: new Map([...project.decisions, ['ọja', yes('ọja')]]) };
    const { rows } = wordRows(next, view(next), { search: '', standing: 'yes', order: 'often' }, 0, 10);
    expect(rows.map(({ word }) => word)).toEqual(['ọja', 'bàtà']);
  });
});
