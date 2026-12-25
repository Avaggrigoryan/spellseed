import {
  buildLexicon, compileDictionary, coverageOf, indexRecognition, measure, suspicion, wordStates, type CompiledDictionary, type Coverage,
  type Lexicon, type Project, type ReportCard, type Suspicion, type WordState,
} from '@spellseed/core';
import { count, ofHundred } from '../terminal.ts';

/** What follows from a project, each part worked out when it is first asked for. The project must not change meanwhile. */
export class View {
  readonly project: Project;
  #lexicon?: Lexicon;
  #suspicions?: Suspicion[];
  #states?: WordState[];
  #coverage?: Coverage;
  #compiled?: CompiledDictionary;
  #report?: MeasuredReport;

  /** The word list can be handed over when neither texts nor settings differ from those it was made from. */
  constructor(project: Project, lexicon?: Lexicon, suspicions?: Suspicion[]) {
    this.project = project;
    this.#lexicon = lexicon;
    this.#suspicions = suspicions;
  }

  get lexicon(): Lexicon {
    return (this.#lexicon ??= buildLexicon(this.project));
  }

  get suspicions(): Suspicion[] {
    return (this.#suspicions ??= suspicion(this.lexicon, this.project.language));
  }

  get states(): WordState[] {
    return (this.#states ??= wordStates(this.project, this.lexicon, this.suspicions));
  }

  get coverage(): Coverage {
    return (this.#coverage ??= coverageOf(indexRecognition(this.project, this.lexicon), this.states, this.project.review.includeOpen));
  }

  get compiled(): CompiledDictionary {
    return (this.#compiled ??= compileDictionary(this.project, this.lexicon, this.states));
  }

  get report(): MeasuredReport {
    return (this.#report ??= reportOf(this));
  }

  /** The same texts after decisions or endings changed. */
  after(project: Project): View {
    return new View(project, this.#lexicon, this.#suspicions);
  }
}

/** What the dictionary makes of the project's own texts, and what the last change did to that. */
export function knownNow({ coverage, lexicon }: View, before: number): string {
  const gained = Math.round((coverage.running - before) * lexicon.totalTokens);
  const change = gained === 0 ? '' : ` That is ${count(Math.abs(gained), 'word')} ${gained > 0 ? 'more' : 'fewer'} than before.`;
  return `The dictionary knows ${ofHundred(coverage.running)} words of these texts.${change}`;
}

export interface MeasuredReport {
  /** null when nothing can be said, because there is no text. */
  report: ReportCard | null;
  /** True when some texts are not at hand and this is the report that came with the project. */
  fromProject: boolean;
  /** Texts that could not be taken into account. */
  missingTexts: string[];
}

/** True when a saved report is about the dictionary that would be written now. */
export function isCurrent(report: ReportCard, compiled: CompiledDictionary): boolean {
  const { entries, accepts, patterns } = compiled.stats;
  const { dictionary } = report;
  return dictionary.entries === entries && dictionary.accepts === accepts && dictionary.patterns === patterns;
}

/**
 * Measures, unless texts are missing and somebody who had them measured this very dictionary before: numbers
 * from only a part of the texts would say less.
 */
function reportOf(view: View): MeasuredReport {
  const { project, lexicon, states, compiled } = view;
  const missingTexts = project.sources.filter(({ text }) => text === undefined).map(({ title }) => title);
  if (missingTexts.length > 0 && project.report && isCurrent(project.report, compiled)) {
    return { report: project.report, fromProject: true, missingTexts };
  }
  return { report: measure(project, lexicon, states, { compiled }), fromProject: false, missingTexts };
}
