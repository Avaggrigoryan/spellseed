import {
  decisionAbout, decisionSpellings, outdatedBy, passingSpellings, tokenize, type Decision, type LanguageSettings, type Project,
} from '@spellseed/core';
import type { ProjectChange } from '../../../state/change.ts';
import type { WordCard } from '../../../worker/word-cards.ts';

type Changes = NonNullable<ProjectChange['decisions']>;

/** Who answers and when, for those who want that kept. */
export type Signature = Pick<Decision, 'by' | 'at'>;

/** A word that is asked about, and the spellings in which a yes is one to this word. */
export type Asked = Pick<WordCard, 'word' | 'settling'>;

/** A word that gets an answer. `as` when it is right in other capitals. */
export type Answered = Asked & { as?: string | undefined };

/** What the project says about a word that is asked about. The worker asks until there is something here. */
export const answerOn = (project: Project, { word, settling }: Asked): Decision | undefined => decisionAbout(word, settling, project);

/** The same word in other capitals when only that is right: "Lagos" for the "lagos" of people who write without them. */
export const rightCapitals = ({ decisions, language }: Project, { word, settling }: Asked): string | undefined =>
  decisionSpellings(word, language.casing).find((spelling) => decisions.get(spelling)?.verdict === 'yes' && !settling.includes(spelling));

/** What the project says about the word, whichever capitals it was decided with. */
export function decisionOn(project: Project, word: string): Decision | undefined {
  const { decisions, language } = project;
  return decisionSpellings(word, language.casing).map((spelling) => decisions.get(spelling)).find(Boolean);
}

/** A word just as somebody wrote it. */
export const asWritten = ({ language }: Project, word: string): Asked => ({ word, settling: passingSpellings(word, language.casing) });

/** Whether somebody has said yes to a word, or to one it passes with. */
export const isAccepted = ({ decisions, language }: Project, word: string): boolean =>
  passingSpellings(word, language.casing).some((spelling) => decisions.get(spelling)?.verdict === 'yes');

/** Whether a word passes as soon as the other one is in the dictionary, and cannot be kept out: "Rose" does with "rose". */
export const passesWith = (word: string, other: string, { casing }: LanguageSettings): boolean => passingSpellings(word, casing).includes(other);

/**
 * One answer about words, with nothing left of what was decided about them before: "Teh" would otherwise go on speaking
 * for "teh".
 */
export function deciding(project: Project, words: readonly Answered[], said: Omit<Decision, 'word'>): Changes {
  return change(
    words.flatMap(({ word, as = word, settling }) => outdatedBy({ word: as, verdict: said.verdict }, settling, project)),
    words.map(({ word, as = word }) => ({ word: as, ...said })),
  );
}

/** The changes that take back every decision about these words. */
export function forgetting(project: Project, words: readonly Asked[]): Changes {
  if (project.decisions.size === 0) return [];
  return change(words.flatMap(({ word, settling }) => outdatedBy({ word, verdict: 'open' }, settling, project)), []);
}

/** The word stays out, the right one goes in. */
export function correcting(project: Project, asked: Asked, fix: string, signature: Signature): Changes {
  const { word, settling } = asked;
  const { decisions, language } = project;
  if (passesWith(word, fix, language)) return deciding(project, [{ ...asked, as: fix }], { verdict: 'yes', ...signature });
  const refused: Decision = { word, verdict: 'no', fix, ...signature };
  const right: Decision = { word: fix, verdict: 'yes', ...signature };
  const outdated = [...outdatedBy(refused, settling, project), ...outdatedBy(right, [], project)];
  // Somebody may have said yes to the right word before. Their name stays on it.
  const isIn = passingSpellings(fix, language.casing).find((spelling) => spelling !== word && decisions.get(spelling)?.verdict === 'yes');
  return isIn === undefined ? change(outdated, [refused, right]) : change(outdated.filter((spelling) => spelling !== isIn), [refused]);
}

/** First what goes, because a new decision may have the same spelling. */
function change(outdated: readonly string[], decisions: readonly Decision[]): Changes {
  return [
    ...Array.from(new Set(outdated), (spelling): Changes[number] => [spelling, null]),
    ...decisions.map((decision): Changes[number] => [decision.word, decision]),
  ];
}

/** What was typed, the way the project writes words, or null when that is not exactly one word. */
export function readWord(text: string, language: LanguageSettings): string | null {
  const typed = text.normalize('NFC').trim();
  const [token, ...more] = [...tokenize(typed, language)];
  return token && more.length === 0 && token.start === 0 && token.end === typed.length ? token.word : null;
}
