import {
  buildLexicon, decisionAbout, decisionsOn, outdatedBy, passesWith, putDecision, settlingFor, type Decision, type Lexicon,
  type Project, type Verdict,
} from '@spellseed/core';
import { asCell } from './sheet.ts';

/** An answer to "does this word belong into the dictionary?". "open" takes an earlier answer back. */
export interface Answer {
  word: string;
  verdict: Verdict | 'open';
  /** null takes a correction away. Without either, one that is there stays: a list of words has no place to say so. */
  fix?: string | null;
  /** The same for a note. */
  note?: string | null;
}

/** A table has only one line for a note. */
const isSame = (given: string | null | undefined, had: string | undefined): boolean =>
  given === undefined || given === (had ?? null) || given === (asCell(had ?? '') || null);

/**
 * Whether the project says so already. Leaves out who said it and when: saying the same thing again changes nothing. Only
 * a yes is about one spelling. The others count for the word in any capitals.
 */
function isKnown({ word, verdict, fix, note }: Answer, before: Decision | undefined): boolean {
  if (before === undefined || verdict === 'open') return before === undefined && verdict === 'open';
  if (before.verdict !== verdict || (verdict === 'yes' && before.word !== word)) return false;
  return isSame(fix, before.fix) && isSame(note, before.note);
}

export interface AnswerSummary {
  yes: number;
  no: number;
  later: number;
  /** Answers taken back. */
  open: number;
  /** Answers the project had already. A yes to "rose" is one to "Rose" as well. */
  unchanged: number;
  /** Those of the changed ones that said something else before. */
  changedTheirMind: string[];
}

export interface Signature {
  /** YYYY-MM-DD. */
  at: string;
  /** Only when people switch it on. */
  by?: string;
}

/** What the project says about a word. A decision about the same word in other capitals can speak for it too. */
export function decisionFor(project: Project, word: string, lexicon: Lexicon): Decision | undefined {
  return decisionAbout(word, settlingFor(word, lexicon, project.language.casing), project);
}

interface Part extends Answer {
  /** The word of the other part, which has an answer of its own. */
  other?: string;
  onlySo?: true;
}

/** An answer with a correction is two: the word stays out, and the right one goes in. */
function partsOf(answer: Answer, { language: { casing } }: Project): Part[] {
  const { word, fix } = answer;
  if (fix === undefined || fix === null) return [answer];
  const right: Answer = { word: fix, verdict: 'yes' };
  // "Rose" passes wherever "rose" does. Then there is nothing to keep out, and only the other spelling goes.
  if (passesWith(word, fix, casing)) return [{ ...right, onlySo: true }];
  return [{ ...answer, other: fix }, { ...right, other: word }];
}

/**
 * Records answers in the project. The report card goes as soon as one of them is new, because it was about other words.
 * How the texts write a word says whether a yes in other capitals was one to this word.
 */
export function applyAnswers(project: Project, answers: readonly Answer[], { at, by }: Signature, lexicon: Lexicon = buildLexicon(project)): AnswerSummary {
  const summary: AnswerSummary = { yes: 0, no: 0, later: 0, open: 0, unchanged: 0, changedTheirMind: [] };
  const { decisions, language: { casing } } = project;
  const saidOf = (word: string): Decision | undefined => decisions.get(word) ?? decisionFor(project, word, lexicon);
  for (const answer of answers) {
    const parts = partsOf(answer, project).map((part) => ({ ...part, before: saidOf(part.word) }));
    const said = saidOf(answer.word);
    if (isKnown(answer, said)) {
      summary.unchanged += parts.length;
      continue;
    }
    // Somebody may have said something else about the right word since. A correction that is there already is no news about it.
    const hasNewFix = said?.verdict !== 'no' || said.fix !== answer.fix;
    for (const { before, other, onlySo, ...part } of parts) {
      const { word, verdict } = part;
      const isRightWord = verdict === 'yes' && other !== undefined;
      // Whoever lists "Rose" among the names does not want to lose "rose".
      const isCovered = verdict === 'yes' && !onlySo
        && decisionsOn(word, project).some((each) => each.verdict === 'yes' && each.word !== word && passesWith(word, each.word, casing));
      if (isCovered || isKnown(part, before) || (isRightWord && !hasNewFix)) {
        summary.unchanged++;
        continue;
      }
      if (before !== undefined && before.word !== other && before.verdict !== 'later' && before.verdict !== verdict) summary.changedTheirMind.push(word);
      // Otherwise an old answer about "Teh" would go on speaking for "teh".
      for (const spelling of outdatedBy({ word, verdict }, settlingFor(word, lexicon, casing), project)) {
        if (spelling !== other) decisions.delete(spelling);
      }
      if (verdict !== 'open') {
        const kept = before?.verdict === verdict ? before : undefined;
        const { fix = kept?.fix, note = kept?.note } = part;
        putDecision(project, {
          word, verdict,
          ...(verdict === 'yes' && before?.noSuggest ? { noSuggest: true } : {}),
          ...(fix ? { fix } : {}),
          ...(by === undefined ? {} : { by }),
          at,
          ...(note ? { note } : {}),
        });
      }
      summary[verdict]++;
    }
  }
  if (summary.yes + summary.no + summary.later + summary.open > 0) delete project.report;
  return summary;
}
