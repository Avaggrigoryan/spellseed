import { decisionSpellings, passingSpellings, wordKey, type Decision, type Project, type Verdict } from '@spellseed/core';

/** Leaves out who said it and when: saying the same thing again changes nothing. */
function isSame(a: Decision | undefined, b: Decision | undefined): boolean {
  return a?.word === b?.word && a?.verdict === b?.verdict && a?.fix === b?.fix && a?.note === b?.note && a?.noSuggest === b?.noSuggest;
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

/** What the project says about a word, whatever capitals it was decided with. */
export function decisionFor(project: Project, word: string): Decision | undefined {
  return decisionSpellings(word, project.language.casing).map((spelling) => project.decisions.get(spelling)).find(Boolean);
}

/** An answer with a correction is two: the word stays out, and the right one goes in. */
function withCorrections(answers: readonly Answer[], { language: { casing } }: Project): (Answer & { onlySo?: true })[] {
  return answers.flatMap((answer) => {
    if (answer.fix === undefined) return [answer];
    const right: Answer = { word: answer.fix, verdict: 'yes' };
    // When only the capitals differ, that is one and the same word, and the other spelling goes.
    return wordKey(answer.word, casing) === wordKey(answer.fix, casing) ? [{ ...right, onlySo: true as const }] : [answer, right];
  });
}

/** Records answers in the project. The report card goes as soon as one of them is new, because it was about other words. */
export function applyAnswers(project: Project, answers: readonly Answer[], { at, by }: Signature): AnswerSummary {
  const summary: AnswerSummary = { yes: 0, no: 0, later: 0, open: 0, unchanged: 0, changedTheirMind: [] };
  const { decisions, language: { casing } } = project;
  for (const { word, verdict, fix, note, onlySo } of withCorrections(answers, project)) {
    const before = decisionFor(project, word);
    const decision: Decision | undefined = verdict === 'open' ? undefined : {
      word, verdict,
      ...(verdict === 'yes' && before?.noSuggest ? { noSuggest: true } : {}),
      ...(fix === undefined ? {} : { fix }),
      ...(by === undefined ? {} : { by }),
      at,
      ...(note === undefined ? {} : { note }),
    };
    // Whoever lists "Rose" among the names does not want to lose "rose".
    const isCovered = verdict === 'yes' && !onlySo && passingSpellings(word, casing).some((other) => other !== word && decisions.get(other)?.verdict === 'yes');
    if (isCovered || isSame(before, decision)) {
      summary.unchanged++;
      continue;
    }
    if (before !== undefined && before.verdict !== 'later' && before.verdict !== verdict) summary.changedTheirMind.push(word);
    // Otherwise an old answer about "Teh" would go on speaking for "teh".
    for (const spelling of decisionSpellings(word, casing)) decisions.delete(spelling);
    if (decision !== undefined) decisions.set(word, decision);
    summary[verdict]++;
  }
  if (summary.yes + summary.no + summary.later + summary.open > 0) delete project.report;
  return summary;
}
