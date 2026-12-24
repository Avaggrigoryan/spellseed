import { exampleProject, exampleTruth } from '@spellseed/core';
import { describe, expect, it } from 'vitest';
import { ALIKE, FORMS, ODD, STORY, TALORI } from '../src/screens/front/talori.ts';
import { createViews } from '../src/worker/view.ts';

/** The front page shows the example project before anybody opens it. What it says has to be true there. */
describe('Talori on the front page', () => {
  const project = exampleProject();
  const text = project.sources.map((source) => source.text).join('\n');
  const { entries } = createViews()(project).lexicon;
  const count = (word: string) => [...entries.values()].find((entry) => entry.word === word)?.count ?? 0;
  const formsOf = (base: string) => FORMS.map((parts) => [base, ...parts.slice(1)].join(''));

  it('is the language of the example', () => {
    expect(project.language).toMatchObject(TALORI);
  });

  it('quotes its texts', () => {
    expect(text).toContain(STORY);
    expect(text).toContain(ODD.before + ODD.word + ODD.after);
  });

  it('shows a mistake that is in them once, next to a word that is common', () => {
    expect(exampleTruth().mistakes).toContainEqual(expect.objectContaining({ wrong: ODD.word, right: ODD.near }));
    expect(count(ODD.word)).toBe(1);
    expect(count(ODD.near)).toBe(ODD.nearCount);
  });

  it('knows which forms are in the texts, and guesses only real ones', () => {
    const { words } = exampleTruth();
    for (const { base, seen } of ALIKE) {
      const forms = formsOf(base);
      expect(forms.map((form) => count(form) > 0), base).toEqual(seen);
      for (const form of forms) expect(words, form).toContain(form);
    }
    for (const form of formsOf('tala')) expect(words).toContain(form);
  });
});
