import { buildLexicon, reviewQueue, suspicion, wordStates, type Decision, type Project } from '@spellseed/core';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { updateStates } from '../src/worker/states.ts';
import { createViews } from '../src/worker/view.ts';
import { no, projectWith, source, yes } from './helpers.ts';

const WORDS = ['ama', 'Ama', 'AMA', 'straße', 'STRASSE', 'strasse', 'ilé', 'Ilé', 'iIe', 'ọmọ', 'ìwé', 'foo-bar', 'foo', 'bar', 'İzmir', 'ışık'];

const word = fc.constantFrom(...WORDS);
const decision = fc.record({ word, verdict: fc.constantFrom('yes', 'no', 'later') }) as fc.Arbitrary<Decision>;
const decisions = fc.array(decision, { maxLength: 6 }).map((list) => new Map(list.map((each) => [each.word, each])));

describe('states after a decision', () => {
  it('are the same as when all of them are worked out again', async () => {
    await fc.assert(
      fc.property(
        fc.array(word, { minLength: 1, maxLength: 60 }), decisions, decisions, fc.constantFrom('default', 'turkic', 'none'),
        (words, first, second, casing) => {
          // Filler, so that a few changes count as few.
          const filler = Array.from({ length: 40 }, (_, index) => `w${'abcdefghij'[index % 10]}${'klmn'[index % 4]}${'opqrs'[index % 5]}`);
          const base = projectWith([source('a', [...words, ...filler].join(' '))]);
          const project: Project = { ...base, language: { ...base.language, casing }, decisions: first };
          const lexicon = buildLexicon(project);
          const suspicions = suspicion(lexicon, project.language);
          const before = { decisions: first, states: wordStates(project, lexicon, suspicions) };
          const next = { ...project, decisions: second };
          expect(updateStates(next, lexicon, suspicions, before)).toEqual(wordStates(next, lexicon, suspicions));
        },
      ),
      { numRuns: 300 },
    );
  });

  it('leaves what it was given as it was', () => {
    const project = projectWith([source('a', 'ọmọ ilé ìwé ọba aṣọ')]);
    const lexicon = buildLexicon(project);
    const suspicions = suspicion(lexicon, project.language);
    const states = wordStates(project, lexicon, suspicions);
    updateStates({ ...project, decisions: new Map([['ilé', yes('ilé')]]) }, lexicon, suspicions, { decisions: project.decisions, states });
    expect(new Set(states)).toEqual(new Set(['open']));
  });
});

describe('the queue of the view', () => {
  it('has the order of the engine and leaves out what an ending explains', () => {
    const project = projectWith();
    const text = 'tala talano mira mirano tala mira kovo kovono dusi';
    const patterns: Project['patterns'] = [{
      id: 'p', name: 'tala', example: { base: 'tala', forms: ['talano'] }, enabled: true,
      ops: [{ pre: { strip: '', add: '' }, suf: { strip: '', add: 'no' } }],
      members: [{ word: 'tala', verdict: 'yes', except: [] }],
    }];
    const now = { ...project, sources: [source('a', text)], patterns, decisions: new Map([['dusi', no('dusi')], ['kovo', { word: 'kovo', verdict: 'later' as const }]]) };
    const view = createViews()(now);
    const { lexicon, suspicions, states, coverage, queue, knownBy } = view;
    const wordsOf = (ids: readonly number[]) => ids.map((id) => lexicon.entries[id]!.word);
    expect([...queue.open, ...queue.later]).toEqual(reviewQueue(lexicon, suspicions, states, 'useful', coverage.known));
    expect(wordsOf(queue.open)).toEqual(['mira', 'mirano', 'kovono']);
    expect(wordsOf(queue.later)).toEqual(['kovo']);
    expect(knownBy[lexicon.byKey.get('talano')!]).toBe('ending');
  });

  it('still asks about words that go into the dictionary undecided', () => {
    const base = projectWith([source('a', 'ọmọ ilé')]);
    const view = createViews()({ ...base, review: { ...base.review, includeOpen: true } });
    expect(view.queue.open).toHaveLength(2);
  });
});
