import { defaultLanguage } from '@spellseed/core';
import { describe, expect, it } from 'vitest';
import { isRespelled } from '../src/screens/project/letters/counting.ts';
import {
  roleOf, withApostrophe, withIgnored, withoutCapitals, withoutReplacement, withReplacement, withRole,
} from '../src/screens/project/letters/draft.ts';
import { piecesOf } from '../src/screens/project/letters/Glyph.tsx';
import { codeOf, isInvisible, nameOf, nameOrCode, visible } from '../src/screens/project/letters/names.ts';
import { entriesWith, letterFacts } from '../src/worker/letters.ts';
import { APOSTROPHE_SIGNS } from '../src/worker/signs.ts';
import { createViews } from '../src/worker/view.ts';
import { no, projectWith, source, yes } from './helpers.ts';

const viewOf = createViews();
const factsOf = (text: string, more: Parameters<typeof projectWith>[1] = {}) => {
  const project = projectWith([source('a', text)], more);
  return letterFacts(project, viewOf(project));
};
const chars = (found: { char: string }[]) => found.map(({ char }) => char);
/** A text in which the usual letters are not rare. */
const USUAL = Array.from('bdgkmnt', (a) => Array.from('aeiou', (b) => Array.from('bdgkmnt', (c) => `${a}${b}${c}${b}`).join(' ')).join(' ')).join(' ');

describe('letters', () => {
  it('come in the order of the alphabet, accents with their letters', () => {
    const { alphabet, ownOrder, mainScript } = factsOf('ọba àlá bàbá ẹja', { language: defaultLanguage('yo') });
    expect(chars(alphabet)).toEqual(['a', 'á', 'à', 'b', 'ẹ', 'j', 'l', 'ọ']);
    expect(ownOrder).toBe(Intl.Collator.supportedLocalesOf('yo').length > 0);
    expect(mainScript).toBe('Latn');
  });

  it('of another alphabet are one question, at the end of the list, until all their words are answered', () => {
    const text = 'дом кот нос рот Google Yandex дом кот нос рот';
    const language = defaultLanguage('ru');
    const { foreign, alphabet, odd } = factsOf(text, { language });
    expect(foreign).toHaveLength(1);
    expect(foreign[0]).toMatchObject({ script: 'Latn', words: 2, open: ['Google', 'Yandex'] });
    expect(foreign[0]!.letters).not.toContain('о');
    expect(chars(odd).filter((char) => /\p{Script=Latin}/u.test(char))).toEqual([]);
    expect(alphabet.at(-1)!.script).toBe('Latn');
    const one = factsOf(text, { language, decisions: new Map([['google', no('google')]]) });
    expect(one.foreign[0]).toMatchObject({ words: 2, open: ['Yandex'] });
    const both = factsOf(text, { language, decisions: new Map([['google', no('google')], ['yandex', yes('yandex')]]) });
    expect(both.foreign).toEqual([]);
  });

  it('that are rare are asked about, until somebody says that they belong', () => {
    const { odd } = factsOf(`${USUAL} qan`);
    expect(odd).toMatchObject([{ char: 'q', issue: 'rare', open: ['qan'] }]);
    const language = { ...projectWith([]).language, knownLetters: ['q'] };
    expect(factsOf(`${USUAL} qan`, { language }).odd).toEqual([]);
    // Among few words every letter would be rare.
    expect(factsOf('ilé qan')).toMatchObject({ odd: [], rareFrom: 200 });
    expect(factsOf(USUAL).rareFrom).toBeNull();
  });

  it('typed on another keyboard are shown letter by letter', () => {
    const text = 'дoм кот нос рот'; // The o of the first word is Latin.
    const { mixed } = factsOf(text, { language: defaultLanguage('ru') });
    expect(mixed).toEqual({ words: 1, examples: [{ typed: 'дoм', read: 'дом' }] });
    expect(factsOf('дом кот', { language: defaultLanguage('ru') }).mixed.words).toBe(0);
  });

  it('are found with their words, a letter with accents only as a whole', () => {
    const { lexicon } = viewOf(projectWith([source('a', 'ọba ọ̀rẹ́ ọ̀rẹ́ oko')]));
    const words = (letter: string) => entriesWith(lexicon, [letter]).map(({ word }) => word);
    expect(words('ọ')).toEqual(['ọba']);
    expect(words('ọ̀')).toEqual(['ọ̀rẹ́']);
    expect(words('o')).toEqual(['oko']);
  });
});

describe('signs', () => {
  it('between letters are found, with what is at the edges of words', () => {
    const { inner, apostrophes, apostropheEdges } = factsOf("intel·ligent n'ilé n’ọmọ 'ppæt (·abc)");
    const dot = inner.find(({ char }) => char === '·')!;
    expect(dot).toMatchObject({ count: 1, examples: ['intel·ligent'], edge: { count: 1 } });
    expect(chars(apostrophes).sort()).toEqual(["'", '’']);
    expect(apostropheEdges).toEqual(["'ppæt"]);
  });

  it('over letters say whether they can be left out', () => {
    const { marks } = factsOf('ọ̀nà ẹ̀tọ́');
    // The grave is free on ọ and ẹ and fused with a in à.
    expect(marks.find(({ char }) => char === '\u0300')).toMatchObject({ partOf: ['à'] });
    const { marks: points } = factsOf('שָׁלוֹם', { language: defaultLanguage('he') });
    expect(points.length).toBeGreaterThan(0);
    expect(points.every(({ partOf }) => partOf.length === 0)).toBe(true);
  });

  it('have a name in plain words when they cannot be seen, and something under them when they stand on letters', () => {
    expect(isInvisible('\u200c')).toBe(true);
    expect(nameOf('\u200c')).toMatch(/invisible/);
    expect(codeOf('\u200c')).toBe('U+200C');
    expect(visible('\u0301')).toBe('◌\u0301');
    expect(visible('á')).toBe('á');
  });

  it('are called by a name, or by their code when they have none here', () => {
    const { marks } = factsOf('ڤُومِ بٜلٜ بٗتٗ بࣱ', { language: defaultLanguage('ha-Arab') });
    expect(Object.fromEntries(marks.map(({ char }) => [codeOf(char), nameOrCode(char)]))).toEqual({
      'U+0640': 'stretching line', 'U+064F': 'damma', 'U+0650': 'kasra', 'U+065C': 'dot below, a vowel sign', 'U+0657': 'turned damma', 'U+08F1': 'U+08F1',
    });
  });
});

describe('capitals', () => {
  it('are shown with a word that has both', () => {
    expect(factsOf('A a Ilé ilé wá').capitals).toEqual({ example: 'ilé' });
    expect(factsOf('شهر كتاب', { language: defaultLanguage('ar') }).capitals).toBeNull();
  });
});

describe('a wish for other settings', () => {
  const language = projectWith([]).language;

  it('takes the capital along, there and back', () => {
    const both = withReplacement([], 'ǝ', 'ẹ', language);
    expect(both).toEqual([{ from: 'ǝ', to: 'ẹ' }, { from: 'Ǝ', to: 'Ẹ' }]);
    expect(withoutCapitals(both, language)).toEqual([both[0]]);
    expect(withoutReplacement(both, both[0]!, language)).toEqual([]);
    expect(withReplacement(both, 'ǝ', 'e', language)).toEqual([{ from: 'ǝ', to: 'e' }, { from: 'Ǝ', to: 'E' }]);
    expect(withReplacement([], '7', 'ʔ', language)).toEqual([{ from: '7', to: 'ʔ' }]);
    // A capital with a wish of its own stays when the small letter goes.
    const own = [{ from: 'ǝ', to: 'ẹ' }, { from: 'Ǝ', to: 'A' }];
    expect(withoutCapitals(own, language)).toEqual(own);
    expect(withoutReplacement(own, own[0]!, language)).toEqual([own[1]]);
    // The same one, but not the same object: the worker has given the list back meanwhile.
    expect(withoutReplacement(structuredClone(both), both[0]!, language)).toEqual([]);
  });

  it('gives a sign one of three roles', () => {
    const settings = { ...language, wordChars: "'-", edgeChars: '' };
    for (const role of ['ends', 'inside', 'edge'] as const) expect(roleOf('·', { ...settings, ...withRole('·', role, settings) })).toBe(role);
    expect(withRole('-', 'ends', settings)).toEqual({ wordChars: "'", edgeChars: '' });
    expect(withRole('-', 'edge', settings)).toEqual({ wordChars: "'-", edgeChars: '-' });
  });

  it('offers the prime of Skolt Sami, and others for it once it is chosen', () => {
    const language = defaultLanguage('sms');
    const text = "Sääʹmǩiõll lij kueʹll. Son vuäinn kue'll da kue’ll.";
    const typed = chars(factsOf(text, { language }).apostrophes);
    expect(typed).toContain('ʹ');
    expect(nameOf('ʹ')).toBe('prime, a letter');
    expect(chars(factsOf("kue'll", { language }).apostrophes)).toEqual(["'"]);

    const project = projectWith([source('a', text)], {
      language: { ...language, ...withApostrophe('ʹ', typed, [...APOSTROPHE_SIGNS], language) },
      decisions: new Map([['kueʹll', yes('kueʹll')]]),
    });
    const { lexicon, compiled } = viewOf(project);
    expect(lexicon.entries.find(({ word }) => word === 'kueʹll')?.count).toBe(3);
    // Programs that send another apostrophe get the same word.
    expect(compiled.aff).toContain("ICONV ' ʹ\n");
    expect(compiled.aff).toContain('ICONV ’ ʹ\n');
  });

  it('for one apostrophe names it in every list', () => {
    const all = ["'", '’', 'ʼ'];
    const settings = { ...language, wordChars: "'-", edgeChars: "'" };
    expect(withApostrophe('ʼ', ["'", '’'], all, settings)).toEqual({ apostrophe: 'ʼ', wordChars: '-ʼ', edgeChars: 'ʼ' });
    expect(withApostrophe(null, ["'", '’'], all, settings)).toEqual({ apostrophe: null, wordChars: "-'’", edgeChars: "'’" });
    // Where apostrophes end a word, they still do.
    expect(withApostrophe('’', [], all, { ...settings, wordChars: '-', edgeChars: '' })).toMatchObject({ wordChars: '-', edgeChars: '' });
  });

  it('leaves a mark out and takes it back', () => {
    const settings = { ...language, ignoreChars: 'ـ' };
    const { ignoreChars } = withIgnored('\u064e', true, settings);
    expect([...ignoreChars]).toEqual(['ـ', '\u064e']);
    expect(withIgnored('\u064e', false, { ...settings, ignoreChars })).toEqual({ ignoreChars: 'ـ' });
  });
});

it('words may be spelled in another way after every setting, but not after an answer about a letter', () => {
  const project = projectWith([source('a', 'ilé')]);
  const { language, clean } = project;
  const but = (more: Partial<typeof project>) => isRespelled(project, { ...project, ...more });
  expect(but({ language: { ...language, knownLetters: ['q'] }, decisions: new Map([['ilé', yes('ilé')]]) })).toBe(false);
  expect(but({ language: { ...language, ignoreChars: '\u0301' } })).toBe(true);
  expect(but({ language: { ...language, casing: 'none' } })).toBe(true);
  expect(but({ clean: { ...clean, replacements: [{ from: 'q', to: 'k' }] } })).toBe(true);
  // Taken back, it is as before.
  expect(but({ language: { ...language }, clean: { ...clean } })).toBe(false);
});

it('the marker is on the whole letter', () => {
  const { language } = projectWith([]);
  expect(piecesOf('ọ̀rẹ́', new Set(['ẹ́']), language).filter(({ isWanted }) => isWanted)).toEqual([{ text: 'ẹ́', isWanted: true }]);
  expect(piecesOf('Ọba', new Set(['ọ']), language)[0]).toEqual({ text: 'Ọ', isWanted: true });
});
