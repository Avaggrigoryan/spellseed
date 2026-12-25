import {
  buildLexicon, compileDictionary, coverageOf, indexRecognition, measure, reviewQueue, suspicion, wordKey, wordStates, type CompiledDictionary,
  type Coverage, type Lexicon, type Project, type Recognition, type ReportCard, type Suspicion, type WordState,
} from '@spellseed/core';
import { updateStates } from './states.ts';

/** Remembers the last result as long as none of the inputs is replaced. Projects are never changed in place. */
function remember<T>(
  inputs: (project: Project) => unknown[],
  compute: (project: Project, previous: T | undefined, previousInputs: unknown[]) => T,
): (project: Project) => T {
  let last: { inputs: unknown[]; value: T } | undefined;
  return (project) => {
    const now = inputs(project);
    if (!last || now.length !== last.inputs.length || now.some((input, index) => input !== last!.inputs[index])) last = { inputs: now, value: compute(project, last?.value, last?.inputs ?? []) };
    return last.value;
  };
}

/** Of the texts, what their word counts depend on. Compared by content: the worker gets new copies with every change. */
const textsOf = ({ sources }: Project) => sources.flatMap(({ id, text, words }) => [id, text, words]);
/** Of the settings of the language, those that decide what is a word and which words are the same. */
const spellingOf = ({ language }: Project) => {
  const { tag, wordChars, edgeChars, ignoreChars, apostrophe, casing } = language;
  return [tag, wordChars, edgeChars, ignoreChars, apostrophe, casing];
};

/** Everything that is worked out from a project, each part only when somebody asks for it and it is out of date. */
export interface View {
  readonly lexicon: Lexicon;
  readonly suspicions: Suspicion[];
  readonly states: WordState[];
  /** What the dictionary, written now, would know of the project's own text. */
  readonly coverage: Coverage;
  /** By entry id: what makes a word known that nobody decided. A taught ending, or both halves of "foo-bar". */
  readonly knownBy: ('ending' | 'parts' | null)[];
  /** All entries in the order in which they are asked about, as if none was decided. */
  readonly usefulOrder: number[];
  /** Entries that wait for an answer, the most useful first: what nobody has decided, and what was put off. */
  readonly queue: { open: number[]; later: number[] };
  /** Whether it would know this word. Only for words from the texts. */
  accepts(word: string): boolean;
  /** The dictionary as it would be written now. */
  readonly compiled: CompiledDictionary;
  /** How well it does on text it has not seen: measured now, unless the project holds a report that is still true. */
  readonly report: ReportCard | null;
}

export function createViews(): (project: Project) => View {
  const counted = remember((p) => [...textsOf(p), ...spellingOf(p), p.clean, p.sharedCounts], buildLexicon);
  /** The same object as long as the words are the same. A new title is no reason to count a million words again. */
  const lexicon = (p: Project): Lexicon => {
    const result = counted(p);
    p.sources.forEach(({ title }, index) => (result.sources[index]!.title = title));
    return result;
  };
  const suspicions = remember((p) => [lexicon(p), ...spellingOf(p)], (p) => suspicion(lexicon(p), p.language));
  const states = remember(
    (p) => [p.decisions, p.review, suspicions(p)],
    (p, previous: WordState[] | undefined, [decisions, review, before]) =>
      previous && review === p.review && before === suspicions(p)
        ? updateStates(p, lexicon(p), suspicions(p), { decisions: decisions as Project['decisions'], states: previous })
        : wordStates(p, lexicon(p), suspicions(p)),
  );
  const recognition = remember(
    (p) => [lexicon(p), p.patterns, p.decisions, p.language],
    (p, previous: Recognition | undefined) => indexRecognition(p, lexicon(p), previous),
  );
  const coverage = remember(
    (p) => [recognition(p), states(p), p.review],
    (p) => coverageOf(recognition(p), states(p), p.review.includeOpen),
  );
  // As if no word had been decided. Sorting is the slow part, and answers do not change the order.
  const usefulOrder = remember(
    (p) => [suspicions(p)],
    (p) => reviewQueue(lexicon(p), suspicions(p), lexicon(p).entries.map(() => 'open')),
  );
  const knownBy = remember(
    (p) => [recognition(p), states(p), p.review],
    (p) => {
      // Undecided words that go into the dictionary unseen still have to be asked about.
      const { known } = p.review.includeOpen ? coverageOf(recognition(p), states(p)) : coverage(p);
      const { isForm } = recognition(p).fixed;
      return states(p).map((state, id) => {
        if ((state !== 'open' && state !== 'later') || !known[id]) return null;
        return isForm[id] ? 'ending' : 'parts';
      });
    },
  );
  const queue = remember(
    (p) => [knownBy(p), usefulOrder(p)],
    (p) => {
      const now = states(p);
      const explained = knownBy(p);
      const waiting = (state: WordState) => usefulOrder(p).filter((id) => now[id] === state && !explained[id]);
      return { open: waiting('open'), later: waiting('later') };
    },
  );
  const compiled = remember(
    // The title and the licence stand at the top of the affix file.
    (p) => [lexicon(p), states(p), p.decisions, p.patterns, p.info, p.language],
    (p) => compileDictionary(p, lexicon(p), states(p)),
  );
  const measured = remember(
    (p) => [lexicon(p), states(p), p.patterns, p.language],
    (p) => measure(p, lexicon(p), states(p), { compiled: compiled(p) }),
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
    get knownBy() {
      return knownBy(project);
    },
    get usefulOrder() {
      return usefulOrder(project);
    },
    get queue() {
      return queue(project);
    },
    accepts(word) {
      const id = lexicon(project).byKey.get(wordKey(word, project.language.casing));
      return id !== undefined && coverage(project).known[id] === 1;
    },
    get compiled() {
      return compiled(project);
    },
    get report() {
      return project.report ?? measured(project);
    },
  });
}
