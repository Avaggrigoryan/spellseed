import { acceptedAs, type Project, type Verdict } from '@spellseed/core';
import { store, type ChangeLabel } from '../../../state/index.ts';
import { answerOn, correcting, deciding, forgetting, type Asked } from './answers.ts';
import { signature } from './reviewer.ts';

export type Answer =
  /** `as` when it is right with another first letter. */
  | { verdict: Verdict; word: string; as?: string }
  /** It should be something else. */
  | { verdict: 'fix'; word: string; fix: string };

const ONE = { yes: 'words.stepYes', no: 'words.stepNo', later: 'words.stepLater' } as const;
const MANY = { yes: 'words.stepYesMany', no: 'words.stepNoMany', later: 'words.stepLaterMany' } as const;

/** The answer about the word on a card. Returns false when it only says again what was said before, which changes nothing. */
export function record(answer: Answer, asked: Asked): boolean {
  const project = store.project.value!;
  if (isSaid(project, answer, asked)) return false;
  if (answer.verdict === 'fix') {
    const { word, fix } = answer;
    store.edit({ decisions: correcting(project, asked, fix, signature()) }, { key: 'words.stepFix', values: { word, fix } });
  } else {
    const { word, as, verdict } = answer;
    store.edit(
      { decisions: deciding(project, [{ ...asked, as }], { verdict, ...signature() }) },
      { key: ONE[verdict], values: { word: as ?? word } },
    );
  }
  return true;
}

function isSaid(project: Project, answer: Answer, asked: Asked): boolean {
  const before = answerOn(project, asked);
  if (answer.verdict === 'fix') return before?.fix === answer.fix && acceptedAs(answer.fix, project) !== undefined;
  if (before?.verdict !== answer.verdict || before.fix) return false;
  // Only a yes is about one spelling.
  return answer.verdict !== 'yes' || before.word === (answer.as ?? answer.word);
}

/**
 * One answer for many words, as one step. Those that have it already keep what was said with it: who said it, what the
 * word should be, and that "Rose" is right in small letters.
 */
export function recordMany(verdict: Verdict, words: readonly Asked[], label?: ChangeLabel): void {
  const project = store.project.value!;
  const others = words.filter((asked) => answerOn(project, asked)?.verdict !== verdict);
  if (others.length === 0) return;
  store.edit(
    { decisions: deciding(project, others, { verdict, ...signature() }) },
    label ?? { key: MANY[verdict], values: { count: others.length } },
  );
}

/** Takes back what was decided about these words. Returns how many decisions there were. */
export function forget(words: readonly Asked[]): number {
  const changes = forgetting(store.project.value!, words);
  if (changes.length > 0) store.edit({ decisions: changes }, { key: 'words.stepForget', values: { count: changes.length } });
  return changes.length;
}
