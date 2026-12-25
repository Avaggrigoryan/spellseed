import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import {
  decisionAbout, decisionsApart, decisionSpellings, outdatedBy, passingSpellings, settlingFor, settlingSpellings, timesWritten,
} from '../../src/review/index.ts';
import type { Decision, Verdict } from '../../src/types.ts';
import { decide, lexicon, project } from './helpers.ts';

/** What the project says about a word that these texts have. */
const about = (word: string, texts: string[], ...decisions: Decision[]) => {
  const lex = lexicon(texts);
  return decisionAbout(word, settlingFor(word, lex, 'default'), project({ decisions }));
};
const outdated = (word: string, verdict: Verdict | 'open', texts: string[], ...decisions: Decision[]) =>
  outdatedBy({ word, verdict }, settlingFor(word, lexicon(texts), 'default'), project({ decisions }));

const [yesLagos] = decide('yes', 'Lagos');
const [noLagos] = decide('no', 'lagos');
const SMALL = ['in lagos in lagos in Lagos'];
const NAME = ['in Lagos in Lagos in lagos'];

describe('the decision that speaks for a word', () => {
  test('is a yes only where the texts mostly write it like that', () => {
    expect(about('lagos', SMALL, yesLagos!)).toBeUndefined();
    expect(about('lagos', NAME, yesLagos!)).toBe(yesLagos);
    expect(about('Lagos', SMALL, yesLagos!)).toBe(yesLagos);
    expect(about('LAGOS', SMALL, yesLagos!)).toBe(yesLagos);
  });

  test('is a no or a later in any capitals, but the one in its own spelling first', () => {
    const [no] = decide('no', 'Teh');
    const [later] = decide('later', 'TEH');
    expect(about('teh', ['teh'], no!)).toBe(no);
    expect(about('TEH', [], later!, no!)).toBe(later);
    expect(about('teh', ['teh'], later!, no!)).toBe(no);
    expect(about('ten', ['ten'], no!)).toBeUndefined();
  });

  test('is the yes when both are there: "lagos" stays out, and "Lagos" is right', () => {
    expect(about('lagos', SMALL, noLagos!, yesLagos!)).toBe(noLagos);
    expect(about('Lagos', SMALL, noLagos!, yesLagos!)).toBe(yesLagos);
    expect(about('lagos', NAME, noLagos!, yesLagos!)).toBe(yesLagos);
  });
});

describe('what a new decision takes the place of', () => {
  test('leaves the name alone when somebody refuses the small letters', () => {
    expect(outdated('lagos', 'no', SMALL, yesLagos!)).toEqual([]);
    expect(outdated('lagos', 'later', SMALL, yesLagos!)).toEqual([]);
    expect(outdated('lagos', 'open', SMALL, noLagos!, yesLagos!)).toEqual(['lagos']);
    // Here the yes was one to this word.
    expect(outdated('lagos', 'no', NAME, yesLagos!)).toEqual(['Lagos']);
  });

  test('is a yes that says no more than the new one, and every other answer about the word', () => {
    expect(outdated('lagos', 'yes', SMALL, yesLagos!)).toEqual(['Lagos']);
    expect(outdated('teh', 'yes', ['teh'], ...decide('no', 'Teh'), ...decide('later', 'TEH')).sort()).toEqual(['TEH', 'Teh']);
    expect(outdated('ilé', 'yes', ['ilé'], ...decide('yes', 'ile'))).toEqual([]);
  });

  test('is all that spoke for the word, so that the new one does from then on', async () => {
    const spelling = fc.constantFrom('rose', 'Rose', 'ROSE', 'rOse', 'mine');
    const verdict = fc.constantFrom<Verdict>('yes', 'no', 'later');
    await fc.assert(
      fc.property(
        fc.array(spelling, { maxLength: 12 }), fc.array(fc.record({ word: spelling, verdict }), { maxLength: 5 }), spelling,
        fc.constantFrom<Verdict | 'open'>('yes', 'no', 'later', 'open'),
        (text, before, word, answer) => {
          const lex = lexicon([text]);
          const p = project({ decisions: before });
          const settling = settlingFor(word, lex, 'default');
          const kept = new Map(p.decisions);
          for (const gone of outdatedBy({ word, verdict: answer }, settling, p)) kept.delete(gone);
          const decision = answer === 'open' ? undefined : { word, verdict: answer };
          if (decision) kept.set(word, decision);
          expect(decisionAbout(word, settling, { ...p, decisions: kept })).toBe(decision);
          // Another word keeps its answer.
          expect(kept.get('mine')).toBe(word === 'mine' ? decision : p.decisions.get('mine'));
        },
      ),
      { numRuns: 500 },
    );
  });
});

describe('spellings', () => {
  test('that settle a word are those that let it pass when the texts do not have it like this', () => {
    const lex = lexicon(NAME);
    const [entry] = lex.entries.filter(({ key }) => key === 'lagos');
    expect(settlingFor('lagos', lex, 'default')).toEqual(settlingSpellings(entry!, 'default'));
    for (const word of ['Lagos', 'LAGOS', 'Kano', 'kano']) expect(settlingFor(word, lex, 'default')).toEqual(passingSpellings(word, 'default'));
    expect(settlingFor('Lagos', lex, 'none')).toEqual(['Lagos']);
  });

  test('are counted one by one', () => {
    const lex = lexicon(['in Rose rose ROSE rose rOSe Rose rose']);
    const entry = lex.entries.find(({ key }) => key === 'rose')!;
    expect(['rose', 'Rose', 'ROSE', 'rOSe'].map((word) => timesWritten(word, entry, 'default'))).toEqual([3, 2, 1, 1]);
  });

  test('of a word begin with itself, and each is there once', () => {
    expect(decisionSpellings('isiZulu', 'default')).toEqual(['isiZulu', 'isizulu', 'Isizulu', 'ISIZULU', 'IsiZulu']);
    expect(decisionSpellings('ama', 'none')).toEqual(['ama']);
  });
});

test('decisions apart are about words that no text has, or a name that the texts have in small letters', () => {
  const decisions = [...decide('yes', 'Lagos', 'Kano', 'in'), ...decide('no', 'IN', 'typo'), ...decide('later', 'perhaps')];
  const apart = (texts: string[]) => decisionsApart(project({ decisions }), lexicon(texts)).map(({ word }) => word);
  expect(apart(SMALL)).toEqual(['Lagos', 'Kano', 'typo', 'perhaps']);
  expect(apart(NAME)).toEqual(['Kano', 'typo', 'perhaps']);
});
