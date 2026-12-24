import { applyOp } from '../patterns/ops.ts';
import type { EdgeEdit, FormOp } from '../types.ts';

/** A pattern as Hunspell can express it. */
export interface AffixRules {
  prefixes: EdgeEdit[];
  suffixes: EdgeEdit[];
  /** Every prefix may be combined with every suffix. */
  cross: boolean;
  /** For each op of the pattern: whether the rules above make its form. If not, the form has to be listed as a word. */
  covers: boolean[];
}

const isEmpty = ({ strip, add }: EdgeEdit) => strip === '' && add === '';
const key = ({ strip, add }: EdgeEdit) => `${strip}\0${add}`;

/** Letters that an affix line cannot carry: separators, the start of further flags, and "0", which means "nothing". */
const isWritable = ({ strip, add }: EdgeEdit) => !/[\s/\\#]/.test(strip + add) && strip !== '0' && add !== '0';

export function affixRules(ops: readonly FormOp[], clean: (text: string) => string): AffixRules {
  const cleaned = ops.map(({ pre, suf }) => ({
    pre: { strip: clean(pre.strip), add: clean(pre.add) },
    suf: { strip: clean(suf.strip), add: clean(suf.add) },
  }));
  const prefixes = new Map<string, EdgeEdit>();
  const suffixes = new Map<string, EdgeEdit>();
  const both = new Set<string>();
  const kinds = cleaned.map(({ pre, suf }) => {
    if (!isWritable(pre) || !isWritable(suf)) return 'word';
    if (isEmpty(pre) && isEmpty(suf)) return 'rule';
    if (isEmpty(pre)) suffixes.set(key(suf), suf);
    else if (isEmpty(suf)) prefixes.set(key(pre), pre);
    else {
      both.add(`${key(pre)}\0${key(suf)}`);
      return 'both';
    }
    return 'rule';
  });
  const cross =
    both.size > 0 &&
    both.size === prefixes.size * suffixes.size &&
    [...prefixes.keys()].every((pre) => [...suffixes.keys()].every((suf) => both.has(`${pre}\0${suf}`)));
  return {
    prefixes: [...prefixes.values()],
    suffixes: [...suffixes.values()],
    cross,
    covers: kinds.map((kind) => kind === 'rule' || (kind === 'both' && cross)),
  };
}

/** The forms Hunspell makes of `word` when its line carries the flags of these rules. */
export function ruleForms(word: string, { prefixes, suffixes, cross }: AffixRules): Set<string> {
  const forms = new Set<string>([word]);
  const withSuffix: string[] = [];
  for (const { strip, add } of suffixes) {
    // Hunspell wants at least one letter of the word to be left.
    if (word.length > strip.length && word.endsWith(strip)) withSuffix.push(word.slice(0, word.length - strip.length) + add);
  }
  for (const form of withSuffix) forms.add(form);
  for (const { strip, add } of prefixes) {
    for (const start of cross ? [word, ...withSuffix] : [word]) {
      if (start.length > strip.length && start.startsWith(strip)) forms.add(add + start.slice(strip.length));
    }
  }
  return forms;
}

/** The forms the project says `word` has, in the order of the ops; null where an op does not fit or was marked as wrong. */
export function confirmedForms(word: string, except: readonly number[], ops: readonly FormOp[], clean: (text: string) => string): (string | null)[] {
  return ops.map((op, index) => {
    const form = except.includes(index) ? null : applyOp(word, op);
    return form === null ? null : clean(form);
  });
}

export function sameWords(a: ReadonlySet<string>, b: ReadonlySet<string>): boolean {
  if (a.size !== b.size) return false;
  for (const word of a) if (!b.has(word)) return false;
  return true;
}
