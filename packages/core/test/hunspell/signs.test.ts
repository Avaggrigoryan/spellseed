import { createChecker } from '@spellseed/checker';
import { createEngine } from '@spellseed/engine';
import { describe, expect, it } from 'vitest';
import { compileDictionary } from '../../src/hunspell/index.ts';
import { suspicion, wordStates } from '../../src/review/index.ts';
import { buildLexicon, defaultLanguage, tokenize } from '../../src/text/index.ts';
import type { LanguageSettings } from '../../src/types.ts';
import { projectOf } from '../text/helpers.ts';

/** The dictionary of all words of a text, judged by Hunspell and by our own checker. */
async function dictionaryOf(text: string, language: LanguageSettings) {
  const project = projectOf([text], { language });
  project.review = { ...project.review, includeOpen: true };
  const lexicon = buildLexicon(project);
  const { aff, dic } = compileDictionary(project, lexicon, wordStates(project, lexicon, suspicion(lexicon, language)));
  const [engine, checker] = [await createEngine(aff, dic), createChecker(aff, dic)];
  return {
    aff,
    check(word: string): boolean {
      const answer = engine.check(word);
      expect(checker.check(word), `the checker about ${word}`).toBe(answer);
      return answer;
    },
    dispose: () => engine.dispose(),
  };
}

const ROLES = {
  ends: { wordChars: '', edgeChars: '' },
  inside: { edgeChars: '' },
  edge: {},
};

// Word processors hand over "d'enfants" and "col·legi" in one piece, whatever the sign is in this project.
describe('a sign between two words', () => {
  const apostrophes = [...'\'’‘`´′'];
  const cases = [...apostrophes, '·', '‧', '-', '"', '״', '׳'].flatMap((sign) =>
    (Object.keys(ROLES) as (keyof typeof ROLES)[]).flatMap((role) =>
      (apostrophes.includes(sign) ? [null, "'", '’'] : [null]).map((apostrophe) => ({ sign, role, apostrophe })),
    ),
  );
  it.each(cases)('$sign that means "$role", with $apostrophe for apostrophes', async ({ sign, role, apostrophe }) => {
    const hebrew = '"״׳'.includes(sign);
    const own = apostrophe ?? sign;
    const language = {
      ...defaultLanguage(hebrew ? 'he' : 'oc'),
      wordChars: own, edgeChars: own, ignoreChars: '', apostrophe, splitAtHyphen: false, ...ROLES[role],
    };
    const [a, b, c] = hebrew ? ['אב', 'גד', 'הו'] : ['col', 'enfants', 'nas'];
    const { check, dispose } = await dictionaryOf(`${a} ${b} ${a}${sign}${c} ${c}`, language);
    for (const typed of [a, `${a}${sign}${b}`, `${b}${sign}${a}`, `${a}${sign}${c}`, `${a}${sign}x${b}`, `x${a}${sign}${b}`]) {
      const words = [...tokenize(typed, language)].map(({ word }) => word);
      expect(check(typed), typed).toBe(words.every(check));
    }
    expect(check(`${a}${sign}${c}`)).toBe(true);
    expect(check(`${a}${sign}${b}`)).toBe(role === 'ends');
    dispose();
  });
});

describe('the palochka', () => {
  const text = 'кӀант кӏант хьан кӀорни';

  it('is known in every way it is typed', async () => {
    const { aff, check, dispose } = await dictionaryOf(text, defaultLanguage('ce'));
    // As \u04c0, \u04cf, Latin I and l, Ukrainian І and і.
    for (const char of ['\u04c0', '\u04cf', 'I', 'i', 'l', '\u0406', '\u0456']) expect(check(`к${char}ант`), char).toBe(true);
    expect(check('К\u04c0АНТ')).toBe(true);
    expect(check('к1ант')).toBe(false);
    // The dictionary has the letter in one way only, so the other would never be suggested.
    expect(/^TRY .*/m.exec(aff)![0]).toContain('\u04c0');
    expect(aff).not.toMatch(/^TRY .*\u04cf/m);
    dispose();
  });

  it('leaves letters alone that a word needs', async () => {
    const { check, dispose } = await dictionaryOf(`${text} Iran illa`, defaultLanguage('ce'));
    expect(['Iran', 'illa', 'к\u0406ант', 'к\u04cfант'].map(check)).toEqual([true, true, true, true]);
    dispose();
  });

  it('is nothing special elsewhere', async () => {
    const { aff, dispose } = await dictionaryOf('кіт і кіно', defaultLanguage('uk'));
    expect(aff).not.toContain('\u04c0');
    dispose();
  });
});
