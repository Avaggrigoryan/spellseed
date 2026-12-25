import { leadingScript, normalizeText, scriptCounts, tokenize, type LanguageSettings, type Suspicion, type SuspicionReason } from '@spellseed/core';
import { count } from '../terminal.ts';

const UNCLEANED = { dedupeLines: false, fixMixedScripts: false, replacements: [], excludedLines: [] };

/**
 * A word somebody typed or listed, written the way the project writes words: apostrophes unified, marks that
 * do not belong to the spelling taken out. Null when it is not exactly one word in this language.
 */
export function asWord(typed: string, language: LanguageSettings): string | null {
  const text = normalizeText(typed, language, UNCLEANED).trim();
  const [token, ...more] = tokenize(text, language);
  if (token === undefined || more.length > 0 || token.start !== 0 || token.end !== text.length) return null;
  return token.word;
}

/** Why the program asks about a word. Never that it is wrong. */
export function explainReason(reason: SuspicionReason): string {
  switch (reason.kind) {
    case 'near-common':
      return `one letter away from ${reason.word}, seen ${count(reason.count, 'time')}`;
    case 'odd-letters':
      return `unusual letters: ${reason.letters}`;
    case 'mixed-script':
      return 'letters from different scripts';
    case 'repeated-letter':
      return `the same letter three times: ${reason.letters}`;
    case 'seen-once':
      return 'seen once';
    case 'one-source':
      return 'only in one text';
    case 'maybe-name':
      return 'always with a capital, perhaps a name';
    case 'looks-foreign':
      return `may be from another language (${reason.tag})`;
  }
}

export function explain(suspicion: Suspicion | undefined): string {
  return (suspicion?.reasons ?? []).map(explainReason).join('; ');
}

const LEAST = 40;
const MOST = 110;

/** The sentence around a word, or as much of it as fits into one cell of a table. */
export function sentenceAround(text: string, start: number, end: number): { before: string; word: string; after: string } {
  const line = { start: text.lastIndexOf('\n', start - 1) + 1, end: text.indexOf('\n', end) < 0 ? text.length : text.indexOf('\n', end) };
  let before = text.slice(line.start, start);
  let after = text.slice(end, line.end);

  const sentenceEnd = /[.!?…։؟۔।॥።]["'”’»)\]]*(?=\s|$)/gu;
  const lastEnd = [...before.matchAll(sentenceEnd)].at(-1);
  if (lastEnd) before = before.slice(lastEnd.index + lastEnd[0].length);
  const firstEnd = sentenceEnd.exec(after);
  if (firstEnd) after = after.slice(0, firstEnd.index + firstEnd[0].length);

  if (before.length > MOST) before = `… ${before.slice(-LEAST * 2).replace(/^\S*\s+/, '')}`;
  if (after.length > MOST) after = `${after.slice(0, LEAST * 2).replace(/\s+\S*$/, '')} …`;
  return { before: before.trimStart(), word: text.slice(start, end), after: after.trimEnd() };
}

/** Scripts that are several at once, where one text shows only a part. */
const COMPOSITE = new Set(['Jpan', 'Kore', 'Hans', 'Hant', 'Hanb', 'Hrkt']);

/**
 * A warning when a text is in other letters than the language tag stands for, or null. "crh" is Crimean Tatar
 * in Cyrillic letters. If the texts are in Latin ones and the tag is not "crh-Latn", i and ı get mixed up.
 */
export function otherScript(text: string, { tag }: LanguageSettings): string | null {
  const locale = new Intl.Locale(tag);
  const expected = locale.maximize().script;
  const found = leadingScript(scriptCounts(text));
  if (expected === undefined || found === undefined || found === expected || COMPOSITE.has(expected)) return null;
  const nameOf = (script: string): string => new Intl.DisplayNames(['en'], { type: 'script' }).of(script) ?? script;
  const better = new Intl.Locale(tag, { script: found }).toString();
  return `The language tag "${tag}" stands for ${nameOf(expected)} letters, and most letters here are ${nameOf(found)}. If that is how your language is written, make the project with --language ${better} instead, so that capitals and the direction of writing are right.`;
}
