import {
  buildLexicon, decisionAbout, outdatedBy, passingSpellings, settlingFor, type Decision, type Lexicon, type Project, type Verdict,
} from '@spellseed/core';

/**
 * Leaves out who said it and when: saying the same thing again changes nothing. Only a yes is about one spelling. The
 * others count for the word in any capitals.
 */
function isSame(before: Decision | undefined, now: Decision | undefined): boolean {
  if (!before || !now) return before === now;
  return before.verdict === now.verdict && (now.verdict !== 'yes' || before.word === now.word)
    && before.fix === now.fix && before.note === now.note && before.noSuggest === now.noSuggest;
}

/** An answer to "does this word belong into the dictionary?". "open" takes an earlier answer back. */
export interface Answer {
  word: string;
  verdict: Verdict | 'open';
  fix?: string;
  note?: string;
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
  if (fix === undefined) return [answer];
  const right: Answer = { word: fix, verdict: 'yes' };
  // "Rose" passes wherever "rose" does. Then there is nothing to keep out, and only the other spelling goes.
  if (passingSpellings(word, casing).includes(fix)) return [{ ...right, onlySo: true }];
  return [{ ...answer, other: fix }, { ...right, other: word }];
}

/**
 * Records answers in the project. The report card goes as soon as one of them is new, because it was about other words.
 * How the texts write a word says whether a yes in other capitals was one to this word.
 */
export function applyAnswers(project: Project, answers: readonly Answer[], { at, by }: Signature, lexicon: Lexicon = buildLexicon(project)): AnswerSummary {
  const summary: AnswerSummary = { yes: 0, no: 0, later: 0, open: 0, unchanged: 0, changedTheirMind: [] };
  const { decisions, language: { casing } } = project;
  for (const answer of answers) {
    const parts = partsOf(answer, project).map((part) => ({ ...part, before: decisions.get(part.word) ?? decisionFor(project, part.word, lexicon) }));
    for (const { word, verdict, fix, note, other, onlySo, before } of parts) {
      const decision: Decision | undefined = verdict === 'open' ? undefined : {
        word, verdict,
        ...(verdict === 'yes' && before?.noSuggest ? { noSuggest: true } : {}),
        ...(fix === undefined ? {} : { fix }),
        ...(by === undefined ? {} : { by }),
        at,
        ...(note === undefined ? {} : { note }),
      };
      // Whoever lists "Rose" among the names does not want to lose "rose".
      const isCovered = verdict === 'yes' && !onlySo
        && passingSpellings(word, casing).some((spelling) => spelling !== word && decisions.get(spelling)?.verdict === 'yes');
      if (isCovered || isSame(before, decision)) {
        summary.unchanged++;
        continue;
      }
      if (before !== undefined && before.word !== other && before.verdict !== 'later' && before.verdict !== verdict) summary.changedTheirMind.push(word);
      // Otherwise an old answer about "Teh" would go on speaking for "teh".
      for (const spelling of outdatedBy({ word, verdict }, settlingFor(word, lexicon, casing), project)) {
        if (spelling !== other) decisions.delete(spelling);
      }
      if (decision !== undefined) decisions.set(word, decision);
      summary[verdict]++;
    }
  }
  if (summary.yes + summary.no + summary.later + summary.open > 0) delete project.report;
  return summary;
}
