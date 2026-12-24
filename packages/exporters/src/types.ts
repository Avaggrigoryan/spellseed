import type { CompiledDictionary, Lexicon, Project, ReportCard } from '@spellseed/core';

export interface PackageInput {
  project: Project;
  compiled: CompiledDictionary;
  /** null when nothing could be measured. Such a dictionary is labelled a draft. */
  report: ReportCard | null;
  /** YYYY-MM-DD, passed in because the same input has to give the same bytes. */
  date: string;
  /** Saves counting the words again, for the Keyman list. */
  lexicon?: Lexicon;
}

export interface PackageFile {
  /** ASCII letters, digits, dots and hyphens only. */
  name: string;
  mime: string;
  bytes: Uint8Array;
}
