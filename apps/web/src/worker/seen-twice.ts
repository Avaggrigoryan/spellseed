import { wordState, type Project } from '@spellseed/core';
import type { View } from './view.ts';

/**
 * The words that are only accepted without asking when two occurrences are enough, the oddest-looking last. The same
 * whatever the rule is now, so that they are at hand as soon as somebody changes it.
 */
export function seenTwice(project: Project, { lexicon, suspicions }: View): { textWords: number; words: string[] } {
  const asked = { ...project, review: { ...project.review, autoAccept: true, autoMinCount: 2 } };
  const ids = lexicon.entries.flatMap(({ id, count }) => (count === 2 && wordState(asked, lexicon, suspicions, id) === 'auto' ? [id] : []));
  const oddness = (id: number) => suspicions[id]?.score ?? 0;
  return { textWords: lexicon.totalTokens, words: ids.sort((a, b) => oddness(a) - oddness(b) || a - b).map((id) => lexicon.entries[id]!.word) };
}
