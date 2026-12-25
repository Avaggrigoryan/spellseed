import { readFileSync } from 'node:fs';

export interface PinnedFile {
  /** Inside the repository. */
  path: string;
  bytes: number;
  sha256: string;
}

export interface Pinned {
  /** On GitHub, "owner/name". */
  repository: string;
  commit: string;
  licence: string;
}

/** Text that linguists collected and divided into parts long before this program existed. */
export interface Treebank extends Pinned {
  release: string;
  genre: string;
  train?: PinnedFile;
  dev?: PinnedFile;
  test: PinnedFile;
}

/** An existing Hunspell dictionary. */
export interface Judge extends Pinned {
  aff: PinnedFile;
  dic: PinnedFile;
}

export interface BenchLanguage {
  tag: string;
  name: string;
  family: string;
  script: string;
  /** How words are built, in a few plain words. */
  words: string;
  treebank: Treebank & { train: PinnedFile };
  judge?: Judge;
}

/** A widely used language, only there to show what well-kept dictionaries reach. */
export interface ReferenceLanguage {
  tag: string;
  name: string;
  treebank: Treebank;
  judge: Judge;
}

interface LanguageList {
  languages: BenchLanguage[];
  references: ReferenceLanguage[];
}

export const { languages, references } = JSON.parse(
  readFileSync(new URL('../languages.json', import.meta.url), 'utf8'),
) as LanguageList;
