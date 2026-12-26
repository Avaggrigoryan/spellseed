import { store, worker, type ProjectChange } from '../../../state/index.ts';
import { forStep } from '../steps.ts';

type Settings = NonNullable<ProjectChange['set']>;

/**
 * What changes when a text goes: with it go its words, also from the counts that came with the project, and what was
 * said about its lines. Null when the text is gone already, or another project is open by then.
 */
export async function withoutText(id: string): Promise<(Settings & Required<Pick<Settings, 'sources'>>) | null> {
  const project = store.project.peek();
  if (!project?.sources.some((source) => source.id === id)) return null;
  const { clean, sharedCounts } = project;
  const sources = project.sources.filter((source) => source.id !== id);
  const excludedLines = clean.excludedLines.filter((key) => !key.startsWith(`${id}:`));
  const set = { sources, ...(excludedLines.length < clean.excludedLines.length && { clean: { ...clean, excludedLines } }) };
  if (!sharedCounts) return set;
  const left = await forStep(worker.call('sharedCountsWithout', { id }));
  if (left === null) return null;
  // Worked out for a project that has moved on meanwhile. Rare, and quick to do again.
  return store.project.peek() === project ? { ...set, sharedCounts: left } : withoutText(id);
}
