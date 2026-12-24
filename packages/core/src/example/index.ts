import { createProject } from '../project/create.ts';
import { defaultLanguage, newSource } from '../text/index.ts';
import type { LanguageSettings, Project } from '../types.ts';
import { makeLanguage, type LanguageTruth } from './language.ts';

export { makeLanguage } from './language.ts';
export type { ExampleLanguage, ExampleSource, LanguageTruth } from './language.ts';
export type { Mistake } from './mistakes.ts';

/** "mis" is the code for languages that have none; what follows "x" is our own. */
export const EXAMPLE_TAG = 'mis-x-talori';
const SEED = 49;

function exampleLanguage(): LanguageSettings {
  return { ...defaultLanguage('mis'), tag: EXAMPLE_TAG, name: 'Talori', englishName: 'Talori (invented)' };
}

/**
 * A project to play with: six texts in Talori, a language that exists nowhere else, and not one word reviewed.
 * A new copy each time, since projects are changed in place.
 */
export function exampleProject(): Project {
  const language = exampleLanguage();
  const project = createProject(language, {
    title: 'Talori (example)',
    description:
      'Talori is an invented language. It has no speakers and no country: its words, texts and people were made up for trying out Spellseed.',
    authors: ['Spellseed contributors'],
    licence: 'CC0-1.0',
  });
  project.sources = makeLanguage(SEED).sources.map(({ title, english, text }) =>
    newSource(
      {
        title: `${title} (${english})`,
        author: 'Spellseed contributors',
        licence: 'CC0-1.0',
        permission: 'Invented for this example. Free for any use.',
        text,
      },
      language,
    ),
  );
  return project;
}

/** What is true about the texts of `exampleProject()`: every word, every ending, every planted mistake. */
export function exampleTruth(): LanguageTruth {
  return makeLanguage(SEED).truth;
}

export interface TeachingExample {
  base: string;
  /** English, to say what the word means. */
  gloss: string;
  forms: string[];
}

/**
 * Words worth teaching first. The two nouns take the same endings with different vowels, which shows best
 * what the program learns: after "tala" it offers other words with a, o or u, after "hevi" those with e, i or ö.
 */
export const exampleTeaching: readonly TeachingExample[] = [
  { base: 'tala', gloss: 'house', forms: ['talano', 'talaka', 'talan', 'talashi', 'talanoshi'] },
  { base: 'hevi', gloss: 'river', forms: ['hevinö', 'hevike', 'hevin', 'hevishi', 'hevinöshi'] },
  { base: 'mira', gloss: 'see', forms: ['mirat', 'miralo', 'mirasha', 'nemirat'] },
];
