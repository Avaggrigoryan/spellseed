import { titleCase, upperCase, wordKey, type Decision, type Project, type Verdict } from '@spellseed/core';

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
  /** Answers the project had already. */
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

/** Every way to write the word that a decision may be stored under. */
function spellings(word: string, { language: { casing } }: Project): string[] {
  const key = wordKey(word, casing);
  return [...new Set([word, key, titleCase(key, casing), upperCase(key, casing)])];
}

/** What the project says about a word, whatever capitals it was decided with. */
export function decisionFor(project: Project, word: string): Decision | undefined {
  return spellings(word, project).map((spelling) => project.decisions.get(spelling)).find(Boolean);
}

/** An answer with a correction is two: the word stays out, and the right one goes in. */
function withCorrections(answers: readonly Answer[], { language: { casing } }: Project): Answer[] {
  return answers.flatMap((answer): Answer[] => {
    if (answer.fix === undefined) return [answer];
    const right: Answer = { word: answer.fix, verdict: 'yes' };
    // When only the capitals differ, that is one and the same word.
    return wordKey(answer.word, casing) === wordKey(answer.fix, casing) ? [right] : [answer, right];
  });
}

/** Records answers in the project. The report card goes as soon as one of them is new, because it was about other words. */
export function applyAnswers(project: Project, answers: readonly Answer[], { at, by }: Signature): AnswerSummary {
  const summary: AnswerSummary = { yes: 0, no: 0, later: 0, open: 0, unchanged: 0, changedTheirMind: [] };
  const { decisions } = project;
  for (const { word, verdict, fix, note } of withCorrections(answers, project)) {
    const before = decisionFor(project, word);
    const decision: Decision | undefined = verdict === 'open' ? undefined : {
      word, verdict,
      ...(verdict === 'yes' && before?.noSuggest ? { noSuggest: true } : {}),
      ...(fix === undefined ? {} : { fix }),
      ...(by === undefined ? {} : { by }),
      at,
      ...(note === undefined ? {} : { note }),
    };
    if (isSame(before, decision)) {
      summary.unchanged++;
      continue;
    }
    if (before !== undefined && before.verdict !== 'later' && before.verdict !== verdict) summary.changedTheirMind.push(word);
    // Otherwise an old answer about "Teh" would go on speaking for "teh".
    for (const spelling of spellings(word, project)) decisions.delete(spelling);
    if (decision !== undefined) decisions.set(word, decision);
    summary[verdict]++;
  }
  if (summary.yes + summary.no + summary.later + summary.open > 0) delete project.report;
  return summary;
}
