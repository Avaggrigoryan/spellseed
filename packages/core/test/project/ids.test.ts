import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { fileNameForId, idFromFileName, idProblem, makeId } from '../../src/project/ids.ts';
import { sha256 } from '../../src/text/sha256.ts';

describe('file names for ids', () => {
  it.each([
    ['plural-1', 'plural-1'],
    ['Plural', '%50lural'],
    ['ev', 'ev'],
    ['göl', 'g%C3%B6l'],
    ['../x', '%2E%2E%2Fx'],
    ['con', '%63on'],
    ['lpt1', '%6Cpt1'],
    ['a.b', 'a%2Eb'],
    ['𐐷', '%F0%90%90%B7'],
  ])('%j becomes %j and comes back', (id, name) => {
    expect(fileNameForId(id)).toBe(name);
    expect(idFromFileName(name)).toBe(id);
  });

  it('are safe on every system, stay different when only capitals differ, and can be read back', async () => {
    await fc.assert(fc.property(fc.string({ unit: 'binary', minLength: 1 }), (id) => {
      const name = fileNameForId(id);
      expect(name).toMatch(/^[a-z0-9_%A-F-]+$/);
      expect(idFromFileName(name)).toBe(id);
    }));
    expect(fileNameForId('A').toLowerCase()).not.toBe(fileNameForId('a').toLowerCase());
  });

  it.each(['', 'Upper', 'a.b', '%zz', '%61', 'con', '%c3%b6'])('%j is not a name we write', (name) => {
    expect(idFromFileName(name)).toBeNull();
  });

  it('says what is wrong with an id', () => {
    expect(idProblem('ok')).toBeNull();
    expect(idProblem('')).toBe('is empty');
    expect(idProblem('ا'.repeat(40))).toBe('is too long to be a file name');
    expect(idProblem('ا'.repeat(33))).toBeNull();
    expect(idProblem('\ud800')).toBe('contains a broken character');
  });
});

describe('makeId', () => {
  it('is readable when the text is, and stable when it is not', () => {
    const none = new Set<string>();
    expect(makeId('Story of the sea', none)).toBe('story-of-the-sea');
    expect(makeId('Café Été', none)).toBe('cafe-ete');
    expect(makeId('Հեքիաթ', none)).toBe(sha256('Հեքիաթ').slice(0, 6));
    expect(makeId('Հեքիաթ 2', none)).toBe(`2-${sha256('Հեքիաթ 2').slice(0, 6)}`);
    expect(makeId('...', none)).toBe(sha256('...').slice(0, 6));
  });

  it('avoids what is taken', () => {
    expect(makeId('ev', new Set(['ev', 'ev-2']))).toBe('ev-3');
  });
});
