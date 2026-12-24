import type { CleanSettings, LanguageSettings, Project, ProjectInfo, ReviewSettings } from '../types.ts';

/** Values for everything a project file leaves out. They are part of the format, see spec/project-format.md. */

export const DEFAULT_LANGUAGE = {
  direction: 'ltr',
  wordChars: "'-",
  edgeChars: '',
  ignoreChars: '',
  apostrophe: "'",
  casing: 'default',
  splitAtHyphen: true,
} as const satisfies Partial<LanguageSettings>;

/** No licence: choosing one is a decision with consequences, so it is left to the people who made the words. */
export const DEFAULT_INFO: Readonly<ProjectInfo> = {
  title: '',
  description: '',
  authors: [],
  licence: '',
  version: '0.1.0',
};

export const DEFAULT_CLEAN: Readonly<CleanSettings> = {
  dedupeLines: true,
  fixMixedScripts: true,
  replacements: [],
  excludedLines: [],
};

export const DEFAULT_REVIEW: Readonly<ReviewSettings> = {
  autoAccept: true,
  autoMinCount: 3,
  autoMaxSuspicion: 0.25,
  includeOpen: false,
};

export function createProject(language: LanguageSettings, info: Partial<ProjectInfo> = {}): Project {
  return {
    format: 'spellseed-project',
    version: '1.0',
    language: { ...language },
    info: {
      ...DEFAULT_INFO,
      title: language.name,
      ...info,
      authors: [...(info.authors ?? DEFAULT_INFO.authors)],
    },
    clean: { ...DEFAULT_CLEAN, replacements: [], excludedLines: [] },
    review: { ...DEFAULT_REVIEW },
    sources: [],
    decisions: new Map(),
    patterns: [],
  };
}
