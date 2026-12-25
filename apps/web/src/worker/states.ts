import { wordKey, wordState, wordStates, type Decision, type Lexicon, type Project, type Suspicion, type WordState } from '@spellseed/core';

type Decisions = ReadonlyMap<string, Decision>;

/** What the states were worked out from last time. */
export interface StatesBefore {
  decisions: Decisions;
  states: WordState[];
}

/**
 * `wordStates` after some decisions have changed, everything else being the same: only the entries those
 * decisions are about are looked at again. With 100,000 words that is the difference between a tenth of a
 * second and nothing.
 */
export function updateStates(project: Project, lexicon: Lexicon, suspicions: readonly Suspicion[], before: StatesBefore): WordState[] {
  const changed = changedWords(before.decisions, project.decisions);
  if (changed.length > lexicon.entries.length / 4) return wordStates(project, lexicon, suspicions);
  const states = before.states.slice();
  for (const key of new Set(changed.map((word) => wordKey(word, project.language.casing)))) {
    const id = lexicon.byKey.get(key);
    if (id !== undefined) states[id] = wordState(project, lexicon, suspicions, id);
  }
  return states;
}

function changedWords(before: Decisions, now: Decisions): string[] {
  const words: string[] = [];
  let kept = 0;
  for (const [word, decision] of now) {
    const old = before.get(word);
    if (old !== undefined) kept++;
    if (old !== decision) words.push(word);
  }
  if (kept < before.size) for (const word of before.keys()) if (!now.has(word)) words.push(word);
  return words;
}
