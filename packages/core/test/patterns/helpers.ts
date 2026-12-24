import { createProject } from '../../src/project/create.ts';
import { buildLexicon, defaultLanguage, newSource } from '../../src/text/index.ts';
import type { FormOp, Lexicon, Pattern, PatternMember } from '../../src/types.ts';
import { derivePattern } from '../../src/patterns/index.ts';

export const suffix = (add: string, strip = ''): FormOp => ({ pre: { strip: '', add: '' }, suf: { strip, add } });
export const prefix = (add: string, strip = ''): FormOp => ({ pre: { strip, add }, suf: { strip: '', add: '' } });
export const both = (pre: string, suf: string): FormOp => ({
  pre: { strip: '', add: pre },
  suf: { strip: '', add: suf },
});

/** The words of a text as the real text module sees them. */
export function lexiconOf(text: string, tag = 'tr'): Lexicon {
  const language = defaultLanguage(tag);
  const project = createProject(language);
  project.sources = [newSource({ title: 'text', text }, language)];
  return buildLexicon(project);
}

export function teach(base: string, forms: string[], members: PatternMember[] = []): Pattern {
  const draft = derivePattern(base, forms);
  return { id: 'p1', ...draft, members: [...draft.members, ...members] };
}

export const yes = (word: string, except: number[] = []): PatternMember => ({ word, verdict: 'yes', except });
export const no = (word: string): PatternMember => ({ word, verdict: 'no', except: [] });
