import type { FormOp, Pattern } from '../types.ts';
import { applyOp, irregularForms } from '../patterns/index.ts';

/** Answers "which confirmed word is this a form of?" without writing out all forms, which can be millions. */
export interface FormIndex {
  /** Base words that give `word` through an enabled pattern. A confirmed member counts as its own base. */
  basesOf(word: string): string[];
}

interface Rule {
  op: FormOp;
  /** Confirmed members this op applies to. */
  bases: Set<string>;
}

export function indexForms(patterns: readonly Pattern[]): FormIndex {
  const direct = new Map<string, Set<string>>();
  // The same ending is often taught in several patterns; one rule serves them all.
  const rules = new Map<string, Rule>();
  for (const pattern of patterns) {
    if (!pattern.enabled) continue;
    const members = pattern.members.filter((m) => m.verdict === 'yes');
    for (const { word } of members) setOf(direct, word).add(word);
    for (const form of irregularForms(pattern)) setOf(direct, form).add(pattern.example.base);
    pattern.ops.forEach((op, index) => {
      const key = [op.pre.strip, op.pre.add, op.suf.strip, op.suf.add].join('\0');
      const rule = rules.get(key) ?? { op, bases: new Set<string>() };
      rules.set(key, rule);
      for (const { word, except } of members) if (!except.includes(index)) rule.bases.add(word);
    });
  }

  const byEnding = new Map<string, Rule[]>();
  let longest = 0;
  for (const rule of rules.values()) {
    const ending = rule.op.suf.add;
    const same = byEnding.get(ending);
    if (same) same.push(rule);
    else byEnding.set(ending, [rule]);
    longest = Math.max(longest, ending.length);
  }

  return {
    basesOf(word) {
      const found = [...(direct.get(word) ?? [])];
      for (let length = Math.min(longest, word.length); length >= 0; length--) {
        for (const { op, bases } of byEnding.get(word.slice(word.length - length)) ?? []) {
          const { pre, suf } = op;
          if (word.length < pre.add.length + length || !word.startsWith(pre.add)) continue;
          const base = pre.strip + word.slice(pre.add.length, word.length - length) + suf.strip;
          // applyOp has the last word on whether the op fits, so the two can never drift apart.
          if (bases.has(base) && !found.includes(base) && applyOp(base, op) === word) found.push(base);
        }
      }
      return found;
    },
  };
}

function setOf(map: Map<string, Set<string>>, key: string): Set<string> {
  let set = map.get(key);
  if (!set) map.set(key, (set = new Set()));
  return set;
}
