import {
  derivePattern, irregularForms, makeId, type FormOp, type Pattern, type PatternMember, type Project,
} from '@spellseed/core';

const same = (a: FormOp, b: FormOp): boolean =>
  a.pre.strip === b.pre.strip && a.pre.add === b.pre.add && a.suf.strip === b.suf.strip && a.suf.add === b.suf.add;

export interface Taught {
  pattern: Pattern;
  /** Forms that no rule makes. They go into the dictionary as words of their own. */
  irregular: string[];
  isNew: boolean;
}

/** Learns endings from a word and its forms, and puts them into the project. Teaching a word again adds the new forms. */
export function teach(project: Project, base: string, forms: string[]): Taught {
  const draft = derivePattern(base, forms);
  const known = project.patterns.find(({ example }) => example.base === draft.example.base);
  if (known === undefined) {
    const pattern: Pattern = { id: makeId(base, new Set(project.patterns.map(({ id }) => id))), ...draft };
    project.patterns = [...project.patterns, pattern];
    return { pattern, irregular: irregularForms(pattern), isNew: true };
  }

  const added = draft.ops.filter((op) => !known.ops.some((other) => same(op, other)));
  const places = added.map((_, i) => known.ops.length + i);
  const pattern: Pattern = {
    ...known,
    example: { ...known.example, forms: [...new Set([...known.example.forms, ...draft.example.forms])] },
    ops: [...known.ops, ...added],
    members: known.members.map((member) =>
      // Nobody has said yet that the new forms are right for the other words.
      member.word === base || member.verdict === 'no' ? member : { ...member, except: [...member.except, ...places] }),
  };
  project.patterns = project.patterns.map((other) => (other === known ? pattern : other));
  return { pattern, irregular: irregularForms(pattern), isNew: false };
}

export interface MemberAnswers {
  /** Words named one by one. */
  chosen: readonly string[];
  /** Words accepted together. */
  bulk: readonly string[];
  refused: readonly string[];
}

/** Writes down which words take the endings of a pattern and which do not. A new answer replaces an earlier one. */
export function addMembers(project: Project, pattern: Pattern, { chosen, bulk, refused }: MemberAnswers): Pattern {
  const answered = new Set([...chosen, ...bulk, ...refused]);
  const members: PatternMember[] = [
    ...pattern.members.filter(({ word }) => !answered.has(word)),
    ...chosen.map((word): PatternMember => ({ word, verdict: 'yes', except: [] })),
    ...bulk.map((word): PatternMember => ({ word, verdict: 'yes', except: [], via: 'bulk' })),
    ...refused.map((word): PatternMember => ({ word, verdict: 'no', except: [] })),
  ];
  const next = { ...pattern, members };
  project.patterns = project.patterns.map((other) => (other === pattern ? next : other));
  return next;
}
