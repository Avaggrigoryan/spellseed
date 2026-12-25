import { buildLexicon } from '../text/lexicon.ts';
import type { Project, Source } from '../types.ts';
import { titleCase } from '../util.ts';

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
    // Seen in small letters anywhere, a word is written in small letters. "isiZulu" wins over "IsiZulu" in the same way.
    if (known !== undefined) {
      const isSmaller = word === key || titleCase(word, project.language.casing) === known.word;
      counts.set(key, { word: isSmaller ? word : known.word, count: known.count + count });
    }
    else counts.set(key, { word, count });
  }
  next.sharedCounts = new Map([...counts.values()].map(({ word, count }) => [word, count]));
  return next;
}

/**
 * The project without one of its texts. While other texts are not at hand, the words of this one are in the counts
 * that came with the project and have to be taken out there. Without its text nobody knows which words those are:
 * then they stay in the counts, as long as another text is missing too.
 */
export function removeSource(project: Project, id: string): Project {
  const next: Project = { ...project, sources: project.sources.filter((source) => source.id !== id) };
  if (next.sources.length === 0) return { ...next, sharedCounts: undefined };
  const isMissing = ({ text }: Source): boolean => text === undefined;
  if (project.sharedCounts === undefined || !next.sources.some(isMissing) || project.sources.some((source) => source.id === id && isMissing(source))) return next;

  const own = new Map(buildLexicon({ ...project, sharedCounts: undefined }).entries.map(({ key, count }) => [key, count]));
  for (const { key, count } of buildLexicon({ ...next, sharedCounts: undefined }).entries) own.set(key, (own.get(key) ?? 0) - count);
  next.sharedCounts = new Map(
    buildLexicon(project).entries
      .map(({ key, word, count }): [string, number] => [word, count - (own.get(key) ?? 0)])
      .filter(([, count]) => count > 0),
  );
  return next;
}
