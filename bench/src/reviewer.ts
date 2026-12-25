import {
  coverageOf, indexRecognition, reviewQueue, wordStates, type Decision,
} from '@spellseed/core';
import { workedOn, type Ground, type Work } from './grow.ts';
import type { Judgement } from './judge.ts';

export interface Review {
  decisions: Map<string, Decision>;
  yes: number;
  no: number;
}

/**
 * Somebody answers the first words that the program asks about, in the order in which it asks. The
 * answer is yes when the judge, an existing dictionary in real Hunspell, accepts the word.
 *
 * @param before what was done earlier; those answers are kept and not counted
 */
export function review(ground: Ground, judge: Judgement, answers: number, before: Work = {}): Review {
  const { lexicon, suspicions } = ground;
  const project = workedOn(ground, before);
  const states = wordStates(project, lexicon, suspicions);
  const { known } = coverageOf(indexRecognition(project, lexicon), states);
  const decisions = new Map(before.decisions);
  const queue = reviewQueue(lexicon, suspicions, states, 'useful', known).slice(0, answers);
  let yes = 0;
  for (const id of queue) {
    const { word } = lexicon.entries[id]!;
    const right = judge(word);
    if (right) yes++;
    decisions.set(word, { word, verdict: right ? 'yes' : 'no' });
  }
  return { decisions, yes, no: queue.length - yes };
}
