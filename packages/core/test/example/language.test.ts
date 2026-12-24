import { describe, expect, test } from 'vitest';
import { addEnding, inflect } from '../../src/example/grammar.ts';
import { makeLanguage, type ExampleLanguage } from '../../src/example/index.ts';
import { LEXICON } from '../../src/example/lexicon.ts';
import { applyOp } from '../../src/patterns/index.ts';

const WORD = /[\p{L}'’ʼ]+/gu;
const wordsOf = (text: string): string[] => text.match(WORD) ?? [];
const entry = (gloss: string) => LEXICON.find((e) => e.gloss === gloss)!;

describe('Talori grammar', () => {
  test.each([
    ['back vowels', 'house', 'pl.in', 'talanoshi'],
    ['front vowels', 'river', 'pl.in', 'hevinöshi'],
    ['the plural sets the vowel for what follows', 'river', 'pl.to', 'hevinöke'],
    ['mi, with its i, turns the next ending', 'house', 'my.to', 'talamike'],
    ['of, after a vowel', 'house', 'of', 'talan'],
    ['of, after a consonant', 'valley', 'of', 'buruŋan'],
    ['an irregular plural', 'fox', 'pl.with', 'lösenlö'],
    ['a prefix on top of an ending', 'see', 'not.past', 'nemirat'],
  ])('%s: %s.%s', (_, gloss, tags, expected) => {
    expect(inflect(entry(gloss), tags.split('.'))).toBe(expected);
  });

  test('gives a word only the endings its kind takes', () => {
    expect(addEnding('mira', 'verb', 'pl')).toBeNull();
    expect(addEnding('tala', 'noun', 'past')).toBeNull();
    expect(() => inflect(entry('house'), ['past'])).toThrow('house.past');
  });

  test('no two words are written alike, but for two pairs that share a word on purpose', () => {
    const seen = new Map<string, number>();
    for (const { word } of LEXICON) seen.set(word, (seen.get(word) ?? 0) + 1);
    expect([...seen].filter(([, n]) => n > 1).map(([word]) => word).toSorted()).toEqual(['dora', 'mira']);
  });
});

describe.each([49, 1, 2, 3, 4, 5, 6, 7])('makeLanguage(%i)', (seed) => {
  const language: ExampleLanguage = makeLanguage(seed);
  const { sources, truth } = language;
  const all = sources.map(({ text }) => text).join('\n');

  test('writes six texts of about 9,000 words together', () => {
    expect(sources.map(({ genre }) => genre)).toEqual(['news', 'recipes', 'story', 'letters', 'school', 'songs']);
    const count = wordsOf(all).length;
    expect(count).toBeGreaterThan(8000);
    expect(count).toBeLessThan(10_000);
    expect(new Set(wordsOf(all).map((w) => w.toLowerCase())).size).toBeGreaterThan(1000);
  });

  test('the truth explains every single word: valid, a planted mistake, or English', () => {
    const planted = new Set(truth.mistakes.map(({ wrong }) => wrong.toLowerCase()));
    const valid = new Set([...truth.words].map((w) => w.toLowerCase()));
    const english = new Set(wordsOf(truth.foreign).map((w) => w.toLowerCase()));
    const unexplained = wordsOf(all.replace(truth.foreign, ''))
      .map((w) => w.toLowerCase())
      .filter((w) => !valid.has(w) && !planted.has(w));
    expect(unexplained).toEqual([]);
    expect([...english].filter((w) => valid.has(w))).toEqual([]);
  });

  test('every mistake is where the truth says, as often as it says, and is never a real word', () => {
    const textOf = new Map(sources.map(({ genre, text }) => [genre, text]));
    for (const { wrong, right, kind, source, count } of truth.mistakes) {
      const found = wordsOf(textOf.get(source)!).filter((w) => w === wrong);
      expect(found, wrong).toHaveLength(count);
      expect(truth.words.has(wrong), wrong).toBe(false);
      expect(kind === 'apostrophe' || truth.words.has(right), right).toBe(true);
    }
    const kinds = truth.mistakes.map(({ kind }) => kind);
    expect(kinds.filter((k) => k === 'look-alike')).toHaveLength(8);
    expect(kinds.filter((k) => k === 'typo')).toHaveLength(28);
  });

  test('no sentence is broken: all parts are spelled out and capitals follow full stops', () => {
    expect(all).not.toMatch(/undefined|null|NaN|[{}$_]|\.[a-z]/);
    expect(all).not.toMatch(/ {2}| [,.!?]/);
    // “Koshi tu goʼasha?” telat Tomi. is fine: the quotation mark stands in between.
    expect(all).not.toMatch(/[.!?] \p{Ll}/u);
  });

  test('has its page header and its English paragraph', () => {
    const school = sources.find(({ genre }) => genre === 'school')!;
    expect(school.text.split('\n').filter((line) => line === truth.header).length).toBeGreaterThanOrEqual(10);
    expect(all.split(truth.foreign)).toHaveLength(2);
  });
});

test('the same seed gives the same texts, another seed others', () => {
  expect(makeLanguage(3)).toEqual(makeLanguage(3));
  expect(makeLanguage(3).sources[0]!.text).not.toBe(makeLanguage(4).sources[0]!.text);
});

test('the endings in the truth make the forms in the truth', () => {
  const { lexicon, endings } = makeLanguage(1).truth;
  const tala = lexicon.find(({ word }) => word === 'tala')!;
  for (const { op, kinds, after } of endings) {
    if (!kinds.includes('noun') || after === 'front') continue;
    const form = applyOp('tala', op)!;
    // "-an" is for words that end in a consonant.
    if (form !== 'talaan') expect(tala.forms).toContain(form);
  }
  expect(tala.forms).toContain('talanomilö');
});
