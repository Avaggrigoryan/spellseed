import { decisionOf } from '../review/spelling.ts';
import { buildLexicon, dictionaryShape, shapeOf, smallLetters } from '../text/lexicon.ts';
import type { Project, Source, WordEntry } from '../types.ts';
import { capitalized, type Casing } from '../util.ts';

/**
 * How often each word occurs, for those who will have the project without its texts. The spelling is all they will know
 * about its capitals. So it is the one that the dictionary has: "Lagos", when somebody said yes to that, also where the
 * texts have it in small letters once.
 */
export function countsOf(project: Project, entries: readonly WordEntry[]): Map<string, number> {
  return new Map(entries.map((entry) => {
    const said = decisionOf(entry, project);
    return [said?.verdict === 'yes' ? said.word : entry.word, entry.count];
  }));
}

/**
 * The project with more texts at the end. While some of the older texts are not at hand, their words are
 * known from the counts that came with the project, and those are for the project as a whole: the words of
 * the new texts have to be added there, or they would be taken for words that were counted already.
 */
export function addSources(project: Project, added: readonly Source[]): Project {
  const next: Project = { ...project, sources: [...project.sources, ...added] };
  if (project.sharedCounts === undefined || project.sources.every(({ text }) => text !== undefined)) return next;

  const words = new Map(buildLexicon({ ...project, sources: [] }).entries.map((entry) => [entry.key, entry]));
  for (const entry of buildLexicon({ ...project, sources: [...added], sharedCounts: undefined }).entries) {
    const known = words.get(entry.key);
    words.set(entry.key, known === undefined ? entry : together(known, entry, project.language.casing));
  }
  next.sharedCounts = countsOf(project, [...words.values()]);
  return next;
}

/** A word that two texts have. Which spelling it gets is decided as if they were one text. */
function together(a: WordEntry, b: WordEntry, casing: Casing): WordEntry {
  const both = { ...a };
  for (const count of ['count', 'lower', 'title', 'upper', 'mixed', 'titleMid'] as const) both[count] += b[count];
  const shape = dictionaryShape(both) ?? 'lower';
  const [first = smallLetters(a.word, casing), second = first] = [a, b].filter(({ word }) => shapeOf(word, casing) === shape)
    .sort((x, y) => y.mixed - x.mixed).map(({ word }) => word);
  // "IsiZulu" may stand at the beginning of a sentence.
  both.word = capitalized(second, casing) === first ? second : first;
  return both;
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
  next.sharedCounts = countsOf(project, buildLexicon({ ...project, sources: [] }).entries
    .map((entry) => ({ ...entry, count: entry.count - (own.get(entry.key) ?? 0) }))
    .filter(({ count }) => count > 0));
  return next;
}
