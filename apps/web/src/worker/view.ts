import {
  buildLexicon, coverageOf, indexRecognition, suspicion, wordKey, wordStates, type Coverage, type Lexicon, type Project,
  type Recognition, type Suspicion, type WordState,
} from '@spellseed/core';

/** Remembers the last result as long as none of the inputs is replaced. Projects are never changed in place. */
function remember<T>(
  inputs: (project: Project) => unknown[],
  compute: (project: Project, previous: T | undefined) => T,
): (project: Project) => T {
  let last: { inputs: unknown[]; value: T } | undefined;
  return (project) => {
    const now = inputs(project);
    if (!last || now.some((input, index) => input !== last!.inputs[index])) last = { inputs: now, value: compute(project, last?.value) };
    return last.value;
  };
}

/** Everything that is worked out from a project, each part only when somebody asks for it and it is out of date. */
export interface View {
  readonly lexicon: Lexicon;
  readonly suspicions: Suspicion[];
  readonly states: WordState[];
  /** What the dictionary, written now, would know of the project's own text. */
  readonly coverage: Coverage;
  /** Whether it would know this word. Only for words from the texts. */
  accepts(word: string): boolean;
}

export function createViews(): (project: Project) => View {
  const lexicon = remember((p) => [p.sources, p.clean, p.language, p.sharedCounts], buildLexicon);
  const suspicions = remember((p) => [lexicon(p), p.language], (p) => suspicion(lexicon(p), p.language));
  const states = remember(
    (p) => [p.decisions, p.review, suspicions(p)],
    (p) => wordStates(p, lexicon(p), suspicions(p)),
  );
  const recognition = remember(
    (p) => [lexicon(p), p.patterns, p.decisions],
    (p, previous: Recognition | undefined) => indexRecognition(p, lexicon(p), previous),
  );
  const coverage = remember(
    (p) => [recognition(p), states(p), p.review],
    (p) => coverageOf(recognition(p), states(p), p.review.includeOpen),
  );
  return (project) => ({
    get lexicon() {
      return lexicon(project);
    },
    get suspicions() {
      return suspicions(project);
    },
    get states() {
      return states(project);
    },
    get coverage() {
      return coverage(project);
    },
    accepts(word) {
      const id = lexicon(project).byKey.get(wordKey(word, project.language.casing));
      return id !== undefined && coverage(project).known[id] === 1;
    },
  });
}
