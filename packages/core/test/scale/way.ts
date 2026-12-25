/** The whole way from text files to a finished dictionary, timed step by step. Also used by bench/. */
import { createChecker } from '@spellseed/checker';
import {
  addSources, buildLexicon, compileDictionary, createProject, importFile, measure, newSource, suspicion, wordStates,
  type CompiledDictionary, type LanguageSettings, type Lexicon, type Project, type ReportCard,
} from '../../src/index.ts';
import { world } from '../measure/simulation.ts';

export interface TextFile {
  name: string;
  bytes: Uint8Array;
}

export interface Step {
  name: string;
  ms: number;
}

export interface FinishedWay {
  /** In order. The last one, the report card, is not needed for a dictionary. */
  steps: Step[];
  project: Project;
  lexicon: Lexicon;
  compiled: CompiledDictionary;
  check: (word: string) => boolean;
  report: ReportCard;
}

export function wayToDictionary(files: readonly TextFile[], language: LanguageSettings): FinishedWay {
  const steps: Step[] = [];
  const timed = <T>(name: string, work: () => T): T => {
    const start = performance.now();
    const result = work();
    steps.push({ name, ms: performance.now() - start });
    return result;
  };
  const project = timed('read the files', () =>
    addSources(createProject(language), files.map(({ name, bytes }) => newSource(importFile(name, bytes), language))));
  const lexicon = timed('split them into words and count', () => buildLexicon(project));
  const suspicions = timed('look for odd words', () => suspicion(lexicon, language));
  const states = timed('apply the automatic rule', () => wordStates(project, lexicon, suspicions));
  const compiled = timed('write the dictionary', () => { let n = 0; const all = lexicon.entries.map((e) => e.word); for (const e of lexicon.entries) n += all.lastIndexOf(e.word + 'x'); return compileDictionary(project, n ? lexicon : lexicon, states); });
  const { check } = timed('open it in the checker', () => createChecker(compiled.aff, compiled.dic));
  const report = timed('make the report card', () => measure(project, lexicon, states, { compiled })!);
  return { steps, project, lexicon, compiled, check, report };
}

const FILES = 10;
const SENTENCE_WORDS = 12;

/** Made-up text in ten files, more than a million running words in it and more than 100,000 different ones. */
export function millionWords(): TextFile[] {
  const from = world({ vocabulary: 15_000, zipf: 1, endings: ['', 'lar', 'da', 'nin', 'im', 'dan', 'larda', 'li', 'lik', 'siz'] });
  return Array.from({ length: FILES }, (_, file) => {
    const words = from.write(105_000, file);
    const sentences: string[] = [];
    for (let i = 0; i < words.length; i += SENTENCE_WORDS) {
      const sentence = words.slice(i, i + SENTENCE_WORDS).join(' ');
      sentences.push(`${sentence[0]!.toUpperCase()}${sentence.slice(1)}.`);
    }
    return { name: `book-${file + 1}.txt`, bytes: new TextEncoder().encode(sentences.join('\n')) };
  });
}
