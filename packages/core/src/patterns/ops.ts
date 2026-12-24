import type { EdgeEdit, FormOp, Pattern } from '../types.ts';
import { letters, startsInsideLetter } from './letters.ts';

/** No language needs more; it keeps pasted garbage from costing time. */
const MAX_LETTERS = 200;
const MAX_FORMS = 500;

const same = (): EdgeEdit => ({ strip: '', add: '' });

/**
 * Works out how `base` turns into `form`: what is taken off and put on at either end.
 * Irregular means that too little of the base survives, or that the form repeats the whole base
 * (orang-orang), so that a rule made from it would be nonsense for any other word.
 */
export function deriveOp(base: string, form: string): { op: FormOp } | { irregular: true } {
  const from = letters(base);
  const to = letters(form);
  if (!from.length || !to.length || from.length > MAX_LETTERS || to.length > MAX_LETTERS) return { irregular: true };
  if (base === form) return { op: { pre: same(), suf: same() } };

  const run = longestRun(from, to);
  const needed = Math.max(from.length / 2, from.length > 2 ? 2 : 1);
  if (run.length < needed) return { irregular: true };

  const op: FormOp = {
    pre: { strip: from.slice(0, run.from).join(''), add: to.slice(0, run.to).join('') },
    suf: { strip: from.slice(run.from + run.length).join(''), add: to.slice(run.to + run.length).join('') },
  };
  if (from.length > 1 && (repeats(op.pre.add, base) || repeats(op.suf.add, base))) return { irregular: true };
  return { op };
}

function repeats(added: string, base: string): boolean {
  return added.replace(/^[^\p{L}\p{M}]+|[^\p{L}\p{M}]+$/gu, '') === base;
}

/**
 * Longest stretch of letters found in both words. Between equally long ones, take the one that leaves the
 * beginning of both words alone, then the one that leaves the end alone, then the leftmost.
 */
function longestRun(a: string[], b: string[]): { from: number; to: number; length: number } {
  let best = { from: 0, to: 0, length: 0 };
  let bestRank = 0;
  let previous = new Uint16Array(b.length + 1);
  let current = new Uint16Array(b.length + 1);
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const length = a[i - 1] === b[j - 1] ? previous[j - 1]! + 1 : 0;
      current[j] = length;
      if (length === 0 || length < best.length) continue;
      const rank = i === length && j === length ? 2 : i === a.length && j === b.length ? 1 : 0;
      if (length > best.length || rank > bestRank) {
        best = { from: i - length, to: j - length, length };
        bestRank = rank;
      }
    }
    [previous, current] = [current, previous];
  }
  return best;
}

/** The form that `op` makes of `base`, or null when `base` does not have the letters it takes off. */
export function applyOp(base: string, op: FormOp): string | null {
  const { pre, suf } = op;
  // At least one letter has to survive, or every word would "fit" a rule that replaces it whole.
  if (pre.strip.length + suf.strip.length >= base.length) return null;
  if (!base.startsWith(pre.strip) || !base.endsWith(suf.strip)) return null;
  const end = base.length - suf.strip.length;
  const stem = base.slice(pre.strip.length, end);
  // An op from a file may name "e" where this word has "é" written as two characters.
  if (pre.strip + pre.add !== '' && startsInsideLetter(stem)) return null;
  if (startsInsideLetter(suf.strip)) return null;
  return pre.add + stem + suf.add;
}

/** All forms of a word, in the order of the pattern's ops. */
export function formsOf(pattern: Pick<Pattern, 'ops'>, word: string): (string | null)[] {
  return pattern.ops.map((op) => applyOp(word, op));
}

/** Everything about a new pattern except the id, which only the project can hand out. */
export type PatternDraft = Omit<Pattern, 'id'>;

/**
 * Learns a pattern from one example word and its forms. Irregular forms stay in `example.forms`
 * without an op; `irregularForms` finds them again. Throws a RangeError for more than 500 forms.
 */
export function derivePattern(base: string, forms: string[]): PatternDraft {
  const word = tidy(base);
  const kept = [...new Set(forms.map(tidy))].filter((form) => form !== '' && form !== word);
  if (kept.length > MAX_FORMS) throw new RangeError(`One example word can have at most ${MAX_FORMS} forms.`);
  const ops: FormOp[] = [];
  for (const form of kept) {
    const result = deriveOp(word, form);
    if ('op' in result) ops.push(result.op);
  }
  return {
    name: word,
    example: { base: word, forms: kept },
    ops,
    members: word === '' ? [] : [{ word, verdict: 'yes', except: [] }],
    enabled: true,
  };
}

const tidy = (text: string): string => text.normalize('NFC').trim();

/** Forms the user typed in that no rule makes: they belong in the dictionary as words of their own. */
export function irregularForms(pattern: Pick<Pattern, 'example'>): string[] {
  const { base, forms } = pattern.example;
  return forms.filter((form) => 'irregular' in deriveOp(base, form));
}

export interface OpDescription {
  kind: 'same' | 'prefix' | 'suffix' | 'both';
  /** The word taken apart, in reading order. "stays" is empty when no base word was given. */
  parts: { role: 'removed' | 'added' | 'stays'; text: string }[];
  /** As grammars write it: "-ler", "un-", "ge-…-t"; what is taken off comes first: "-ar → -o". */
  short: string;
}

/** Data for showing an op. Wording is left to the interface. */
export function describeOp(op: FormOp, base?: string): OpDescription {
  const { pre, suf } = op;
  const touchesStart = pre.strip !== '' || pre.add !== '';
  const touchesEnd = suf.strip !== '' || suf.add !== '';
  const applies = base !== undefined && applyOp(base, op) !== null;
  const stem = applies ? base.slice(pre.strip.length, base.length - suf.strip.length) : '';
  const parts: OpDescription['parts'] = [
    { role: 'removed', text: pre.strip },
    { role: 'added', text: pre.add },
    { role: 'stays', text: stem },
    { role: 'removed', text: suf.strip },
    { role: 'added', text: suf.add },
  ];
  const before = edges(pre.strip, suf.strip);
  const after = edges(pre.add, suf.add);
  return {
    kind: touchesStart ? (touchesEnd ? 'both' : 'prefix') : touchesEnd ? 'suffix' : 'same',
    parts: parts.filter((part) => part.text !== '' || part.role === 'stays'),
    short: before === '' ? after : `${before} → ${after === '' ? '∅' : after}`,
  };
}

function edges(start: string, end: string): string {
  const left = start === '' ? '' : `${start}-`;
  const right = end === '' ? '' : `-${end}`;
  return left && right ? `${left}…${right}` : left + right;
}
