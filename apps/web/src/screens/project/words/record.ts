import type { Decision, Verdict } from '@spellseed/core';
import { store, type ChangeLabel } from '../../../state/index.ts';
import { correcting, deciding, forgetting } from './answers.ts';
import { signature } from './reviewer.ts';

export type Answer =
  /** `as` when it is right with another first letter. */
  | { verdict: Verdict; word: string; as?: string }
  /** It should be something else. */
  | { verdict: 'fix'; word: string; fix: string };

const ONE = { yes: 'words.stepYes', no: 'words.stepNo', later: 'words.stepLater' } as const;
const MANY = { yes: 'words.stepYesMany', no: 'words.stepNoMany', later: 'words.stepLaterMany' } as const;

export function record(answer: Answer): void {
  const project = store.project.value!;
  if (answer.verdict === 'fix') {
    const { word, fix } = answer;
    store.edit({ decisions: correcting(project, word, fix, signature()) }, { key: 'words.stepFix', values: { word, fix } });
  } else {
    const word = answer.as ?? answer.word;
    const decision: Decision = { word, verdict: answer.verdict, ...signature() };
    store.edit({ decisions: deciding(project, [decision]) }, { key: ONE[answer.verdict], values: { word } });
  }
}

/** One answer for many words, as one step. */
export function recordMany(verdict: Verdict, words: readonly string[], label?: ChangeLabel): void {
  const by = signature();
  const decisions = words.map((word): Decision => ({ word, verdict, ...by }));
  store.edit({ decisions: deciding(store.project.value!, decisions) }, label ?? { key: MANY[verdict], values: { count: words.length } });
}

/** Takes back what was decided about these words. Returns how many decisions there were. */
export function forget(words: readonly string[]): number {
  const changes = forgetting(store.project.value!, words);
  if (changes.length > 0) store.edit({ decisions: changes }, { key: 'words.stepForget', values: { count: changes.length } });
  return changes.length;
}
