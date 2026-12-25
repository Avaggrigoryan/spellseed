import { wordState, type Project } from '@spellseed/core';
import type { View } from './view.ts';

/** The words that would be accepted without asking if two occurrences were enough, the oddest-looking last. */
export function seenTwice(project: Project, { lexicon, states, suspicions }: View): { textWords: number; words: string[] } {
  const asked = { ...project, review: { ...project.review, autoMinCount: 2 } };
  const ids = lexicon.entries.flatMap(({ id }) => (states[id] === 'open' && wordState(asked, lexicon, suspicions, id) === 'auto' ? [id] : []));
  const oddness = (id: number) => suspicions[id]?.score ?? 0;
  return { textWords: lexicon.totalTokens, words: ids.sort((a, b) => oddness(a) - oddness(b) || a - b).map((id) => lexicon.entries[id]!.word) };
}
