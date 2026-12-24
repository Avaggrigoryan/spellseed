import type { CleanSettings, LanguageSettings, Project } from '../../src/types.ts';
import { defaultLanguage } from '../../src/text/index.ts';

export const plainCleaning: CleanSettings = {
  dedupeLines: false,
  fixMixedScripts: false,
  replacements: [],
  excludedLines: [],
};

/** A project around some texts; sources are called s0, s1, … */
export function projectOf(
  texts: (string | undefined)[],
  options: { language?: LanguageSettings; clean?: Partial<CleanSettings>; sharedCounts?: Map<string, number> } = {},
): Project {
  const project: Project = {
    format: 'spellseed-project',
    version: '1.0',
    language: options.language ?? defaultLanguage('en'),
    info: { title: '', description: '', authors: [], licence: '', version: '1.0.0' },
    clean: { ...plainCleaning, ...options.clean },
    review: { autoAccept: false, autoMinCount: 3, autoMaxSuspicion: 0.3, includeOpen: false },
    sources: texts.map((text, i) => ({
      id: `s${i}`, title: `Source ${i}`, shareText: true, sha256: '', words: 7, ...(text === undefined ? {} : { text }),
    })),
    decisions: new Map(),
    patterns: [],
  };
  if (options.sharedCounts !== undefined) project.sharedCounts = options.sharedCounts;
  return project;
}
