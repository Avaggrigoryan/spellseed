import { createChecker } from '@spellseed/checker';
import {
  auditText, buildLexicon, compileDictionary, createProject, newSource, suspicion, wordStates,
  type AuditReport, type CompiledDictionary, type Decision, type LanguageSettings, type Lexicon, type Pattern, type Project,
  type ReviewSettings, type Suspicion, type WordState,
} from '@spellseed/core';

/** Text in a project, before anybody made a decision. */
export interface Ground {
  project: Project;
  lexicon: Lexicon;
  suspicions: Suspicion[];
}

export interface Dictionary {
  project: Project;
  lexicon: Lexicon;
  states: WordState[];
  compiled: CompiledDictionary;
  check: (word: string) => boolean;
}

/** What anybody gets who opens the program and puts in these texts: every setting is the default. */
export function putIn(texts: readonly string[], language: LanguageSettings): Ground {
  const project = createProject(language);
  project.sources = texts.map((text, i) => newSource({ title: `Text ${i + 1}`, text }, language));
  const lexicon = buildLexicon(project);
  return { project, lexicon, suspicions: suspicion(lexicon, language) };
}

export interface Work {
  review?: Partial<ReviewSettings>;
  decisions?: ReadonlyMap<string, Decision>;
  patterns?: readonly Pattern[];
}

/** The project after somebody worked on it. */
export function workedOn(ground: Ground, work: Work): Project {
  const { project } = ground;
  return {
    ...project,
    review: { ...project.review, ...work.review },
    decisions: new Map(work.decisions),
    patterns: [...(work.patterns ?? [])],
  };
}

export function writeDictionary(ground: Ground, work: Work = {}): Dictionary {
  const { lexicon, suspicions } = ground;
  const project = workedOn(ground, work);
  const states = wordStates(project, lexicon, suspicions);
  const compiled = compileDictionary(project, lexicon, states);
  return { project, lexicon, states, compiled, check: createChecker(compiled.aff, compiled.dic).check };
}

/** The simplest alternative to all this: every word of the text goes in. */
export const EVERYTHING: Work = { review: { includeOpen: true } };

export function tryOut(check: (word: string) => boolean, text: string, language: LanguageSettings): AuditReport {
  const report = auditText(check, text, language);
  if (report === null) throw new Error('There are no words in this text.');
  return report;
}
