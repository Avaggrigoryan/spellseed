import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { href, parseRoute, PLACES, type Route } from '../src/router.ts';

describe('addresses', () => {
  it('reads what it writes', async () => {
    const route: fc.Arbitrary<Route> = fc.oneof(
      fc.constantFrom<Route>({ name: 'front' }, { name: 'new' }, { name: 'repair' }, { name: 'about' }, { name: 'kit' }),
      fc.record({ name: fc.constant('project' as const), id: fc.stringMatching(/^[\w-]{1,20}$/), place: fc.constantFrom(...PLACES) }),
      fc.record({ name: fc.constant('project' as const), id: fc.constant('ab12'), place: fc.constant('words' as const), word: fc.string({ minLength: 1, unit: 'binary' }) }),
    );
    await fc.assert(
      fc.property(route, (at) => {
        expect(parseRoute(href(at))).toEqual(at);
      }),
    );
  });

  it('opens a project at its texts when the place is missing or unknown', () => {
    expect(parseRoute('#/project/ab12')).toEqual({ name: 'project', id: 'ab12', place: 'texts' });
    expect(parseRoute('#/project/ab12/lexemes')).toEqual({ name: 'project', id: 'ab12', place: 'texts' });
  });

  it('carries a word along, whatever is in it', () => {
    const address = href({ name: 'project', id: 'ab12', place: 'words', word: "ẹ̀tọ́ n'a?&/%#+" });
    expect(address).toMatch(/^#\/project\/ab12\/words\?word=[\w%+-]+$/);
    expect(parseRoute(address)).toMatchObject({ place: 'words', word: "ẹ̀tọ́ n'a?&/%#+" });
    // Typed by hand, or broken on the way.
    expect(parseRoute('#/project/ab12/words?word=ẹ̀tọ́')).toMatchObject({ word: 'ẹ̀tọ́' });
    expect(parseRoute('#/project/ab12/words?word=%E0%A4%A')).toMatchObject({ place: 'words' });
    expect(parseRoute('#/project/ab12/words?word=')).toEqual({ name: 'project', id: 'ab12', place: 'words' });
  });

  it('leads everything else to the front page', async () => {
    for (const hash of ['', '#', '#/', '#main', '#/project', '#/project/../words', '#/project/<b>/words', '#/nowhere/new']) {
      expect(parseRoute(hash), hash).toEqual({ name: 'front' });
    }
    await fc.assert(
      fc.property(fc.string(), (hash) => {
        parseRoute(hash);
      }),
    );
  });
});
