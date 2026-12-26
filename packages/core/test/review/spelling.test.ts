import { createChecker } from '@spellseed/checker';
import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { compileDictionary } from '../../src/hunspell/index.ts';
import { createProject } from '../../src/project/index.ts';
import {
  decisionAbout, decisionOf, decisionsApart, decisionsOn, outdatedBy, passesWith, passingSpellings, putDecision, settlingFor, settlingSpellings, timesWritten,
} from '../../src/review/index.ts';
import { timesPassing } from '../../src/review/spelling.ts';
import { buildLexicon, defaultLanguage, newSource, tokenize } from '../../src/text/index.ts';
import type { Decision, Verdict } from '../../src/types.ts';
import { upperCase } from '../../src/util.ts';
import { NO_TEXT } from '../hunspell/helpers.ts';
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

  test('is a yes to any spelling where the texts mostly have capitals, which pass with all of them', () => {
    const [yes] = decide('yes', 'McDonald');
    const MOSTLY = ['MCDONALD MCDONALD mcdonald'];
    expect(about('mcdonald', MOSTLY, yes!)).toBe(yes);
    expect(outdated('mcdonald', 'no', MOSTLY, yes!)).toEqual(['McDonald']);
    expect(about('mcdonald', ['MCDONALD mcdonald'], yes!)).toBeUndefined();
    expect(outdated('mcdonald', 'no', ['MCDONALD mcdonald'], yes!)).toEqual([]);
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
    // Of the capitals inside, only one kind is known.
    const [phone] = lexicon(['iPhone iPhone Iphone']).entries;
    expect(['iPhone', 'IPhone', 'Iphone'].map((word) => timesWritten(word, phone!, 'default'))).toEqual([2, 0, 1]);
  });

  test('are counted together when they pass with the same one', () => {
    const lex = lexicon(['in Rose rose ROSE rose rOSe Rose rose']);
    const entry = lex.entries.find(({ key }) => key === 'rose')!;
    const times = (...spellings: string[]) => timesPassing(spellings, entry, 'default');
    expect([times(), times('ROSE'), times('Rose'), times('rose'), times('rOSe'), times('Rose', 'rOSe')]).toEqual([0, 1, 3, 6, 2, 4]);
    const [phone] = lexicon(['iPhone iPhone Iphone']).entries;
    expect([['iPhone'], ['IPhone'], ['Iphone']].map((spellings) => timesPassing(spellings, phone!, 'default'))).toEqual([2, 0, 1]);
  });

  test.each([
    ['rose', 'rose'],
    ['Rose', 'Rose rose'],
    ['ROSE', 'ROSE rose Rose'],
    ['I', 'I i'],
    ['isiZulu', 'isiZulu'],
    ['IsiZulu', 'IsiZulu isiZulu'],
    ["'Tis", "'Tis 'tis"],
    ["'TIS", "'TIS 'tis 'Tis"],
    // A click has no capital either.
    ['ǂGao', 'ǂGao ǂgao'],
    ['ǂGAO', 'ǂGAO ǂgao ǂGao'],
    // These letters stay small when all others are capitals.
    ['ԼևՈՆ', 'ԼևՈՆ լևոն Լևոն'],
    ['STRAßE', 'STRAßE straße Straße'],
  ])('%s passes with %s', (word, spellings) => expect(passingSpellings(word, 'default')).toEqual(spellings.split(' ')));

  /** What a text says about words, and what the project says about each of them. */
  const read = (tag: string, text: string, ...decisions: Decision[]) => {
    const language = defaultLanguage(tag);
    const made = { ...createProject(language), sources: [newSource({ title: 'a', text }, language)], decisions: new Map(decisions.map((each) => [each.word, each])) };
    const lex = buildLexicon(made);
    return { made, lex, said: (word: string) => decisionOf(lex.entries.find((entry) => entry.word === word)!, made)?.word };
  };

  test('have one character for a letter that has one, as the texts do', () => {
    // The small letter for İ, where i has its dot anyway, is two characters.
    const [small, name] = ['i\u0307stanbul', '\u0130stanbul'];
    const { lex, said } = read('kmr', `${name} mezin e. ${name} xweş e.`, ...decide('yes', name));
    expect(settlingFor(small, lex, 'default')).toEqual([small, name]);
    expect(said(small)).toBe(name);
    expect(passingSpellings('\u0130STANBUL', 'default')).toEqual(['\u0130STANBUL', small, name]);
  });

  test('may have the small palochka, for which the dictionary has the large one', () => {
    const [yes] = decide('yes', 'к\u04cfант');
    const { made, lex, said } = read('ce', 'Кӏант вара. Хьан кӀант.', yes!);
    expect(said('кӀант')).toBe(yes!.word);
    expect(decisionsApart(made, lex)).toEqual([]);
    expect(outdatedBy({ word: 'кӀант', verdict: 'no' }, settlingFor('кӀант', lex, 'default'), made)).toEqual([yes!.word]);
  });

  test('are all different words where there are no capitals', () => {
    expect(passingSpellings('ama', 'none')).toEqual(['ama']);
    expect(passesWith('ROSE', 'rose', 'none')).toBe(false);
  });

  /** Every way to write a word with some capitals, as the program reads it from a text. */
  function waysToWrite(small: string, tag: string): string[] {
    const language = defaultLanguage(tag);
    const read = (text: string) => [...tokenize(text.normalize('NFC'), language)][0]!.word;
    const ways = new Set<string>();
    const letters = [...small];
    for (let bits = 0; bits < 2 ** letters.length; bits++) {
      ways.add(read(letters.map((letter, place) => {
        const capital = upperCase(letter, language.casing);
        // "STRASSE" is another word than "straße" for the program.
        return bits & (1 << place) && capital.length === letter.length ? capital : letter;
      }).join('')));
    }
    // Hunspell takes "ʻohana" for "ʻOhana" with a capital apostrophe, or a capital click. The program does not.
    if (/^[ʻǂ]/.test(small)) ways.delete(read(small));
    return [...ways];
  }

  test.each([
    ['en', "o'neil"], ['zu', 'isizulu'], ['haw', 'ʻohana'], ['tr', 'iyiışık'], ['de', 'straße'], ['ce', 'кӀант'], ['rap', 'haꞌapa'], ['hy', 'արևելք'],
    ['el', 'λόγος'], ['naq', 'ǂgaesen'],
  ])('pass here when they pass in the finished dictionary (%s, %s)', (tag, small) => {
    const language = defaultLanguage(tag);
    const ways = waysToWrite(small, tag);
    const wrong: string[] = [];
    for (const listed of ways) {
      const p = createProject(language);
      p.decisions.set(listed, { word: listed, verdict: 'yes' });
      const { aff, dic } = compileDictionary(p, NO_TEXT, []);
      const checker = createChecker(aff, dic);
      for (const word of ways) if (passesWith(word, listed, language.casing) !== checker.check(word)) wrong.push(`${word} with ${listed}`);
    }
    expect(wrong).toEqual([]);
    expect(ways.length).toBeGreaterThanOrEqual(16);
  });
});

test('a decision that is put into a project in place is found from then on', () => {
  const p = project({ decisions: decide('yes', 'Lagos') });
  const [kano] = decide('no', 'KANO');
  expect(decisionsOn('kano', p)).toEqual([]);
  putDecision(p, kano!);
  expect(decisionsOn('kano', p)).toEqual([kano]);
  putDecision(p, decide('later', 'Kano')[0]!);
  // The order says nothing about who was first.
  expect(decisionsOn('kano', p).map(({ word }) => word)).toEqual(['Kano', 'KANO']);
  p.decisions.delete('Kano');
  expect(decisionsOn('kano', p)).toEqual([kano]);
  // Another way to pair capitals makes other groups.
  expect(decisionsOn('lagos', { ...p, language: { casing: 'none' } })).toEqual([]);
});

test('decisions apart are about words that no text has, or a name that the texts have in small letters', () => {
  const decisions = [...decide('yes', 'Lagos', 'Kano', 'in'), ...decide('no', 'IN', 'typo'), ...decide('later', 'perhaps')];
  const apart = (texts: string[]) => decisionsApart(project({ decisions }), lexicon(texts)).map(({ word }) => word);
  expect(apart(SMALL)).toEqual(['Lagos', 'Kano', 'typo', 'perhaps']);
  expect(apart(NAME)).toEqual(['Kano', 'typo', 'perhaps']);
  expect(decisionsApart(project({ decisions: decide('yes', 'McDonald') }), lexicon(['MCDONALD']))).toEqual([]);
});
