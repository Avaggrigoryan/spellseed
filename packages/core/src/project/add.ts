import { buildLexicon } from '../text/lexicon.ts';
import type { Project, Source } from '../types.ts';

/**
 * The project with more texts at the end. While some of the older texts are not at hand, their words are
 * known from the counts that came with the project, and those are for the project as a whole: the words of
 * the new texts have to be added there, or they would be taken for words that were counted already.
 */
export function addSources(project: Project, added: readonly Source[]): Project {
  const next: Project = { ...project, sources: [...project.sources, ...added] };
  if (project.sharedCounts === undefined || project.sources.every(({ text }) => text !== undefined)) return next;

  const before = buildLexicon(project);
  const fresh = buildLexicon({ ...project, sources: [...added], sharedCounts: undefined });
  const counts = new Map(before.entries.map(({ key, word, count }) => [key, { word, count }]));
  for (const { key, word, count } of fresh.entries) {
    const known = counts.get(key);
    // Seen in small letters anywhere, a word is written in small letters.
    if (known !== undefined) counts.set(key, { word: word === key ? word : known.word, count: known.count + count });
    else counts.set(key, { word, count });
  }
  next.sharedCounts = new Map([...counts.values()].map(({ word, count }) => [word, count]));
  return next;
}
