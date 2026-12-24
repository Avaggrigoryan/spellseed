import { compileDictionary } from '../../src/hunspell/index.ts';
import type { CompiledDictionary, Decision, LanguageSettings, Lexicon, Pattern, Project } from '../../src/types.ts';

/** No text at all: these tests are about words that were decided by hand. */
export const NO_TEXT: Lexicon = { entries: [], byKey: new Map(), tokens: new Uint32Array(), blocks: [], sources: [], totalTokens: 0 };

export function language(over: Partial<LanguageSettings> = {}): LanguageSettings {
  return {
    tag: 'qaa',
    name: 'Test',
    direction: 'ltr',
    wordChars: "'-",
    edgeChars: '',
    ignoreChars: '',
    apostrophe: "'",
    casing: 'default',
    splitAtHyphen: true,
    ...over,
  };
}

export interface ProjectParts {
  language?: Partial<LanguageSettings>;
  /** Accepted words. */
  words?: string[];
  decisions?: Decision[];
  patterns?: Partial<Pattern>[];
}

export function project({ language: settings, words = [], decisions = [], patterns = [] }: ProjectParts): Project {
  const all: Decision[] = [...words.map((word): Decision => ({ word, verdict: 'yes' })), ...decisions];
  return {
    format: 'spellseed-project',
    version: '1.0',
    language: language(settings),
    info: { title: 'Test', description: '', authors: [], licence: 'CC0-1.0', version: '1.0.0' },
    clean: { dedupeLines: false, fixMixedScripts: false, replacements: [], excludedLines: [] },
    review: { autoAccept: true, autoMinCount: 3, autoMaxSuspicion: 0.25, includeOpen: false },
    sources: [],
    decisions: new Map(all.map((decision) => [decision.word, decision])),
    patterns: patterns.map((pattern, i) => ({
      id: `p${i}`,
      name: `p${i}`,
      example: { base: '', forms: [] },
      ops: [],
      members: [],
      enabled: true,
      ...pattern,
    })),
  };
}

export function compile(parts: ProjectParts): CompiledDictionary {
  return compileDictionary(project(parts), NO_TEXT, []);
}

export const suffix = (add: string, strip = '') => ({ pre: { strip: '', add: '' }, suf: { strip, add } });
export const prefix = (add: string, strip = '') => ({ pre: { strip, add }, suf: { strip: '', add: '' } });
export const both = (start: string, end: string, strip = '') => ({ pre: { strip: '', add: start }, suf: { strip, add: end } });
export const members = (...words: string[]) => words.map((word) => ({ word, verdict: 'yes' as const, except: [] as number[] }));
