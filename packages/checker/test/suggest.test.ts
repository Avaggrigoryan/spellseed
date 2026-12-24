import { createEngine } from '@spellseed/engine';
import { describe, expect, it } from 'vitest';
import { seededRandom } from '../../core/src/util.ts';
import { createChecker } from '../src/index.ts';
import { files } from './judges.ts';

const suggest = (aff: string[], words: string[], typed: string, max?: number) => createChecker(...files(aff, words)).suggest(typed, max);

describe('suggestions', () => {
  const english = ['the', 'then', 'them', 'they', 'house', 'horse', 'mouse', 'receive', 'definitely', 'a', 'lot', 'Paris', 'letter', 'later', 'color'];
  const letters = 'TRY etaoinshrdlucmfwypvbgkjqxz';

  it.each([
    ['teh', 'the'], ['hous', 'house'], ['hoouse', 'house'], ['huose', 'house'], ['recieve', 'receive'], ['definately', 'definitely'],
    ['leter', 'letter'], ['colour', 'color'],
  ])('%s → %s first', (typed, meant) => expect(suggest([letters], english, typed)[0]).toBe(meant));

  it('come in the capitals that were typed', () => {
    expect(suggest([letters], english, 'Huose')[0]).toBe('House');
    expect(suggest([letters], english, 'HUOSE')[0]).toBe('HOUSE');
    expect(suggest([letters], english, 'paris')[0]).toBe('Paris');
    expect(suggest([letters], english, 'PARSI')[0]).toBe('PARIS');
  });

  it('are none for words that resemble nothing, for long input and for nothing at all', () => {
    expect(['xqzzy', 'x'.repeat(61), '', '...', '12'].map((typed) => suggest([letters], english, typed))).toEqual([[], [], [], [], []]);
  });

  it('respect the number asked for', () => {
    expect(suggest([letters], english, 'thez', 2)).toHaveLength(2);
    expect(suggest([letters], english, 'thez', 0)).toEqual([]);
  });

  it('follow corrections, also into two words', () => {
    const aff = [letters, 'REP 3', 'REP ^alot$ a_lot', 'REP f ph', 'REP ^zzz$ house'];
    expect(suggest(aff, [...english, 'phone'], 'alot')[0]).toBe('a lot');
    expect(suggest(aff, [...english, 'phone'], 'fone')[0]).toBe('phone');
    expect(suggest(aff, english, 'zzz')).toEqual(['house']);
    expect(suggest(aff, english, 'zzzz')).toEqual([]);
  });

  it('split words that ran together', () => expect(suggest([letters], english, 'horsethe')).toEqual(['horse the']));

  it('take a wrong or missing accent for a small mistake', () => {
    const aff = ['TRY ọ̀dèomẹs', 'MAP 2', 'MAP eèé(ẹ́)ẹ', 'MAP oọ(ọ̀)(ọ́)'];
    expect(suggest(aff, ['ọ̀rọ̀', 'oro', 'èdè', 'ẹ́dẹ', 'ode'], 'orọ')).toEqual(['oro', 'ọ̀rọ̀']);
    expect(suggest(aff, ['èdè', 'ede!', 'ode', 'eda'], 'edé')[0]).toBe('èdè');
  });

  it('know the forms that rules make', () => {
    const aff = ['TRY evlrdaki', 'SFX 1 N 3', 'SFX 1 0 ler .', 'SFX 1 0 lerde .', 'SFX 1 ek eği ek', 'PFX 2 N 1', 'PFX 2 0 na .'];
    expect(suggest(aff, ['ev/1', 'dede', 'yemek/1'], 'evlrde')).toEqual(['evlerde']);
    expect(suggest(aff, ['ev/1', 'dede', 'yemek/1'], 'yemği')[0]).toBe('yemeği');
    expect(suggest(aff, ['ev', 'dere/2'], 'nadree')).toEqual(['nadere']);
    // "ev" does not take the ending here, so "evler" would be a word nobody confirmed.
    expect(suggest(aff, ['ev', 'dere/2'], 'evlr')).not.toContain('evler');
  });

  it('correct the wrong half of a hyphenated word', () => {
    expect(suggest([letters], english, 'horse-huose')[0]).toBe('horse-house');
    expect(suggest([letters, 'BREAK 0'], english, 'horse-huose')).toEqual([]);
  });

  it('leave out words marked with NOSUGGEST or FORBIDDENWORD and their forms', () => {
    const aff = [letters, 'NOSUGGEST 8', 'FORBIDDENWORD 9', 'SFX 1 N 1', 'SFX 1 0 s .'];
    expect(suggest(aff, ['damn/8,1', 'damp', 'dame/9'], 'damm')).toEqual(['damp']);
    expect(suggest(aff, ['damn/8,1', 'damp', 'dame/9'], 'damnz')).toEqual(['damp']);
  });

  it('do not offer the capitals that are listed only for Hunspell', () => {
    const [aff, words] = [['TRY sizuabntʉl', 'SUBSTANDARD 7'], ['isiZulu', 'IsiZulu/7', 'ʉla', 'Ʉla/7']];
    expect(suggest(aff, words, 'isizulu')).toEqual(['isiZulu']);
    expect(suggest(aff, words, 'IsiZlu')).toEqual(['IsiZulu']);
    expect(suggest(aff, words, 'Ʉlaa')).toEqual(['Ʉla']);
  });

  it('work in Turkish, right to left and beyond U+FFFF', () => {
    expect(suggest(['LANG tr_TR', 'TRY ilkışehrİ'], ['ılık', 'İstanbul', 'şehir'], 'ILK')).toEqual(['ILIK']);
    expect(suggest(['LANG tr_TR', 'TRY ilkışehrİ'], ['ılık', 'İstanbul', 'şehir'], 'Istanbul')).toEqual(['İstanbul']);
    expect(suggest(['TRY کتابم'], ['کتاب', 'مکتب'], 'کتب')[0]).toBe('کتاب');
    expect(suggest(['TRY 𞤢𞤣𞤤𞤥'], ['𞤢𞤣𞤤𞤢𞤥'], '𞤢𞤣𞤤𞤥')).toEqual(['𞤢𞤣𞤤𞤢𞤥']);
  });
});

it('finds the word that was meant about as often as Hunspell does', async () => {
  const random = seededRandom(7);
  const pick = <T>(items: readonly T[]): T => items[Math.floor(random() * items.length)]!;
  const [onsets, vowels, codas] = ['b d f g k l m n p r s t v z kr st pl', 'a e i o u ei ou', ' n r s l m k'].map((list) => list.split(' '));
  const words = new Set<string>();
  while (words.size < 4000) {
    words.add(Array.from({ length: 2 + Math.floor(random() * 2) }, () => pick(onsets!) + pick(vowels!) + (random() < 0.4 ? pick(codas!) : '')).join(''));
  }
  const alphabet = 'aeioubdfgklmnprstvz';
  const mistake = (word: string) => {
    const at = 1 + Math.floor(random() * (word.length - 1));
    const before = word.slice(0, at);
    return pick([
      before + word.slice(at + 1), before + pick([...alphabet]) + word.slice(at), before + pick([...alphabet]) + word.slice(at + 1),
      word.slice(0, at - 1) + word[at] + word[at - 1] + word.slice(at + 1),
    ]);
  };
  const dictionary = files([`TRY ${alphabet}`, 'SFX 1 N 1', 'SFX 1 0 nun .'], [...words].map((word, i) => (i % 3 === 0 ? `${word}/1` : word)));
  const engine = await createEngine(...dictionary);
  const checker = createChecker(...dictionary);
  const list = [...words];
  let [asked, ours, theirs] = [0, 0, 0];
  while (asked < 400) {
    const at = Math.floor(random() * list.length);
    const meant = at % 3 === 0 && random() < 0.5 ? `${list[at]}nun` : list[at]!;
    const typed = mistake(meant);
    if (checker.check(typed)) continue;
    asked++;
    const suggestions = checker.suggest(typed, 5);
    for (const suggestion of suggestions) expect(suggestion.split(' ').every((part) => engine.check(part)), suggestion).toBe(true);
    if (suggestions.includes(meant)) ours++;
    if (engine.suggest(typed, 5).includes(meant)) theirs++;
  }
  engine.dispose();
  expect(ours / asked).toBeGreaterThan(0.9);
  expect(ours).toBeGreaterThanOrEqual(theirs * 0.97);
});
