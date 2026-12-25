import { titleCase, tokenize, upperCase, wordKey, type Decision, type LanguageSettings, type Project } from '@spellseed/core';
import type { ProjectChange } from '../../../state/change.ts';

type Changes = NonNullable<ProjectChange['decisions']>;

/** Who answers and when, for those who want that kept. */
export type Signature = Pick<Decision, 'by' | 'at'>;

/** Every way to write the word that decisions may be stored under. */
function spellings(word: string, { casing }: LanguageSettings): string[] {
  const key = wordKey(word, casing);
  return [word, key, titleCase(key, casing), upperCase(key, casing)];
}

/** What the project says about the word, whichever capitals it was decided with. */
export function decisionOn(project: Project, word: string): Decision | undefined {
  const { decisions, language } = project;
  return decisions.get(word) ?? spellings(word, language).map((spelling) => decisions.get(spelling)).find(Boolean);
}

/**
 * The changes that make these the only decisions about their words. What was decided earlier about "Teh"
 * would otherwise go on speaking for "teh".
 */
export function deciding(project: Project, decisions: readonly Decision[]): Changes {
  return [...forgetting(project, decisions.map(({ word }) => word)), ...decisions.map((decision): Changes[number] => [decision.word, decision])];
}

/** The changes that take back every decision about these words. */
export function forgetting({ decisions, language }: Project, words: readonly string[]): Changes {
  if (decisions.size === 0) return [];
  const known = new Set(words.flatMap((word) => spellings(word, language)).filter((spelling) => decisions.has(spelling)));
  return [...known].map((spelling) => [spelling, null]);
}

/** The word stays out, the right one goes in. When only the capitals differ, that is one and the same word. */
export function correcting(project: Project, word: string, fix: string, signature: Signature): Changes {
  const right: Decision = { word: fix, verdict: 'yes', ...signature };
  const { casing } = project.language;
  if (wordKey(word, casing) === wordKey(fix, casing)) return deciding(project, [right]);
  const refused: Decision = { word, verdict: 'no', fix, ...signature };
  // Somebody may have said yes to the right word before. Their name stays on it.
  return deciding(project, decisionOn(project, fix)?.verdict === 'yes' ? [refused] : [refused, right]);
}

/** What was typed, the way the project writes words, or null when that is not exactly one word. */
export function readWord(text: string, language: LanguageSettings): string | null {
  const typed = text.normalize('NFC').trim();
  const [token, ...more] = [...tokenize(typed, language)];
  return token && more.length === 0 && token.start === 0 && token.end === typed.length ? token.word : null;
}
