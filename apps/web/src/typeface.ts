import type { Project } from '@spellseed/core';

/*
 * When letters came after the page, lines would break elsewhere with them than with those of the typeface before, and push away
 * what is there already.
 */

/** Nobody waits longer than this for what the page can come up without. */
const LONGEST_WAIT = 500;
/** So many texts and words, and so much of each text, have nearly all letters of a project. */
const SAMPLE = { texts: 100, letters: 2000, words: 2000 };

/** Waits for something, but not long, and not at all when it fails. */
export const soon = (work: Promise<unknown>): Promise<unknown> =>
  Promise.race([work.catch(() => undefined), new Promise((done) => setTimeout(done, LONGEST_WAIT))]);

const load = (family: string, letters?: string) => Promise.all([400, 700].map((weight) => document.fonts.load(`${weight} 1em '${family}'`, letters)));

/** The letters of the interface. */
export const loadFirstLetters = () => soon(load('First Letters'));

/** What a project needs beyond them. Ewe, Hausa, Kazakh and many other languages do. */
export const loadLettersOf = (project: Project) => soon(loadOthers(project));

async function loadOthers({ language, sources, decisions }: Project): Promise<void> {
  const texts = sources.slice(0, SAMPLE.texts).map(({ text = '' }) => text.slice(0, SAMPLE.letters));
  const sample = [language.name, ...texts, ...[...decisions.keys()].slice(0, SAMPLE.words)].join('');
  const first = [...document.fonts].find(({ family }) => family.includes('First Letters'))!;
  const others = lettersBeyond(first.unicodeRange, sample);
  if (others) await load('Andika', others);
}

/** The letters of a text that are not in a range such as "U+20-7E, U+A0", each of them once. */
export function lettersBeyond(unicodeRange: string, text: string): string {
  const range = unicodeRange.replace(/U\+/gi, '').replace(/[\dA-F]+/gi, '\\u{$&}').replace(/[,\s]+/g, '');
  return [...new Set(text.replace(new RegExp(`[${range}]`, 'gu'), ''))].join('');
}
