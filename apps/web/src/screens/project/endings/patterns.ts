import { derivePattern, makeId, type FormOp, type Pattern, type PatternMember, type Project } from '@spellseed/core';
import type { FormRow } from '../../../worker/endings.ts';

/** What somebody wrote into the form: one word, its forms, and a name if they wanted one. */
export interface Lesson {
  base: string;
  forms: string[];
  name: string;
}

export function newPattern(project: Project, { base, forms, name }: Lesson): Pattern {
  const taken = new Set(project.patterns.map(({ id }) => id));
  return { ...derivePattern(base, forms), id: makeId(base, taken), name: name || base };
}

/** What tells a form apart from the others, whatever its place among them. */
export const opKey = ({ pre, suf }: FormOp): string => JSON.stringify([pre.strip, pre.add, suf.strip, suf.add]);

const sameOp = (a: FormOp) => (b: FormOp) => opKey(a) === opKey(b);

/** Forms of the lesson that the pattern does not have yet. */
export function newOps(pattern: Pattern, { base, forms }: Lesson): FormOp[] {
  return derivePattern(base, forms).ops.filter((op) => !pattern.ops.some(sameOp(op)));
}

/**
 * The pattern with other forms. Words that were accepted before have never been seen with a new form, so they
 * only get it when somebody says so (`toAll`). What was said about the forms that stay remains said.
 */
export function reshape(pattern: Pattern, lesson: Lesson, toAll: boolean): Pattern {
  const { ops, example, members: taught } = derivePattern(lesson.base, lesson.forms);
  const before = ops.map((op) => pattern.ops.findIndex(sameOp(op)));
  const members = pattern.members
    .filter(({ word }) => word !== example.base)
    .map((member): PatternMember => {
      if (member.verdict === 'no') return member;
      const isOff = (old: number) => (old < 0 ? !toAll : member.except.includes(old));
      return { ...member, except: before.flatMap((old, index) => (isOff(old) ? [index] : [])) };
    });
  const isSame = ops.length === pattern.ops.length && before.every((old, index) => old === index);
  return {
    ...pattern,
    name: lesson.name || lesson.base,
    example,
    // The same list, so that whatever was worked out with it still holds.
    ops: isSame ? pattern.ops : ops.map((op, index) => pattern.ops[before[index]!] ?? op),
    members: [...taught, ...members],
  };
}

/** What somebody said about one row: the whole word does not belong, or single forms do not exist. */
export interface RowMark {
  out: boolean;
  /** Places among the pattern's forms. */
  off: ReadonlySet<number>;
}

/** Before anybody touched the row: all forms are right but those kept out of the word list. */
export function untouched({ forms }: FormRow): RowMark {
  return { out: false, off: new Set(forms.flatMap((form, index) => (form?.standing === 'refused' ? [index] : []))) };
}

export function toMember({ word }: Pick<FormRow, 'word'>, { out, off }: RowMark): PatternMember {
  return out ? { word, verdict: 'no', except: [] } : { word, verdict: 'yes', except: [...off].sort((a, b) => a - b) };
}

/** The pattern with these answers in the place of earlier ones about the same words. */
export function withMembers(pattern: Pattern, members: readonly PatternMember[]): Pattern {
  const words = new Set(members.map(({ word }) => word));
  return { ...pattern, members: [...pattern.members.filter(({ word }) => !words.has(word)), ...members] };
}

export function withoutMember(pattern: Pattern, word: string): Pattern {
  return { ...pattern, members: pattern.members.filter((member) => member.word !== word) };
}
