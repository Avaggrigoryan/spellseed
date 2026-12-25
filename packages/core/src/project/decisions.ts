import type { Decision, DifferenceSide, PatternMember, Verdict } from '../types.ts';
import { compareWords } from '../util.ts';
import { fingerprint, later } from './fingerprint.ts';

/** How two opinions about the same word become one. Used by merges and for tables that list a word twice. */

/** Equality of flat records; a missing key and an undefined one are the same. */
export function sameRecord(a: object | undefined, b: object | undefined): boolean {
  if (a === b) return true;
  if (a === undefined || b === undefined) return false;
  const x = a as Record<string, unknown>;
  const y = b as Record<string, unknown>;
  for (const key in x) if (x[key] !== y[key]) return false;
  for (const key in y) if (x[key] !== y[key]) return false;
  return true;
}

/**
 * The value of one field after both sides may have changed it. Without a common ancestor a
 * value beats no value. `clash` decides when both sides want something different.
 */
export function pick<T>(
  a: T,
  b: T,
  base: { value: T } | undefined,
  same: (x: T, y: T) => boolean,
  clash: () => T,
): T {
  if (same(a, b)) return a;
  if (base !== undefined) {
    if (same(a, base.value)) return b;
    if (same(b, base.value)) return a;
  }
  if (a === undefined) return b;
  if (b === undefined) return a;
  return clash();
}

const KNOWN = new Set(['word', 'verdict', 'noSuggest', 'fix', 'by', 'at', 'note']);

/** Newer first; the rest only makes the choice the same whichever side is asked first. */
function newerFirst(a: Decision, b: Decision): number {
  const key = (d: Decision): string => [d.by ?? '', d.note ?? '', d.fix ?? '', d.noSuggest ? '1' : ''].join('\t');
  return compareWords(b.at ?? '', a.at ?? '') || compareWords(key(b), key(a));
}

function inWords(d: Decision): string {
  const who = [d.by, d.at].filter((part) => part !== undefined).join(', ');
  return d.verdict + (d.fix === undefined ? '' : ` (${d.fix})`) + (who === '' ? '' : ` [${who}]`);
}

/** `base` is the decision both sides started from; `hasBase` tells "there was none" from "we do not know". */
export function mergeDecision(
  a: Decision | undefined,
  b: Decision | undefined,
  base: Decision | undefined,
  hasBase: boolean,
): { decision: Decision | undefined; conflict: boolean } {
  if (sameRecord(a, b)) return { decision: a, conflict: false };
  if (hasBase) {
    if (sameRecord(a, base)) return { decision: b, conflict: false };
    if (sameRecord(b, base)) return { decision: a, conflict: false };
  }
  // One side withdrew its decision while the other changed it: keep what somebody decided.
  if (a === undefined || b === undefined) return { decision: a ?? b, conflict: false };

  const [newer, older] = newerFirst(a, b) <= 0 ? [a, b] : [b, a];
  const extra: Record<string, unknown> = {};
  for (const side of [older, newer]) {
    for (const [key, value] of Object.entries(side)) if (!KNOWN.has(key)) extra[key] = value;
  }
  const disagreement = [a, b].map(inWords).sort((x, y) => compareWords(y, x)).join(' / ');

  if (a.verdict !== b.verdict && a.verdict !== 'later' && b.verdict !== 'later') {
    // Only one side changed its mind; the other touched a detail.
    if (hasBase && a.verdict === base?.verdict) return { decision: b, conflict: false };
    if (hasBase && b.verdict === base?.verdict) return { decision: a, conflict: false };
    const note = `Two copies disagree: ${disagreement}`;
    return { decision: { ...extra, word: a.word, verdict: 'later', note }, conflict: true };
  }

  const verdict: Verdict = a.verdict === 'later' ? b.verdict : a.verdict;
  const decision: Decision = { ...extra, word: a.word, verdict };
  const meta = a.verdict === b.verdict ? newer : a.verdict === verdict ? a : b;
  const other = meta === a ? b : a;
  if (meta.by !== undefined) decision.by = meta.by;
  if (meta.at !== undefined) decision.at = meta.at;
  const note = meta.note ?? other.note;
  if (note !== undefined) decision.note = note;

  // "later" is no opinion about the details either, so only equal verdicts have theirs compared.
  if (a.verdict !== b.verdict) {
    if (meta.noSuggest) decision.noSuggest = true;
    if (meta.fix !== undefined) decision.fix = meta.fix;
    return { decision, conflict: false };
  }
  const is = <T>(x: T, y: T): boolean => x === y;
  const hidden = pick(a.noSuggest ?? false, b.noSuggest ?? false, base && { value: base.noSuggest ?? false }, is, () => true);
  if (hidden) decision.noSuggest = true;
  let conflict = false;
  const fix = pick(a.fix, b.fix, base && { value: base.fix }, is, () => {
    conflict = true;
    return undefined;
  });
  if (fix !== undefined) decision.fix = fix;
  if (conflict) decision.note = `Two copies disagree: ${disagreement}`;
  return { decision, conflict };
}

/**
 * A third opinion on a word whose question is still open. Nobody has settled it, so it stays open, and each side takes
 * in what was said on the same side: "no" and "no, it is spelled so" are both against "yes". The order of merges does
 * not matter for what is asked.
 */
export function joinOpinions(all: readonly DifferenceSide<Decision>[]): [DifferenceSide<Decision>, DifferenceSide<Decision>] | undefined {
  const together = (sides: DifferenceSide<Decision>[]): DifferenceSide<Decision> => {
    const from = [...new Set(sides.flatMap((side) => side.from?.split(', ') ?? []))].sort(compareWords).join(', ');
    const answer = sides.map((side) => side.answer!).reduce((a, b) => mergeDecision(a, b, undefined, false).decision!);
    return { ...sides[0], ...(from !== '' && { from }), answer };
  };
  const [yes, no] = (['yes', 'no'] as const).map((verdict) => all.filter(({ answer }) => answer?.verdict === verdict)) as [DifferenceSide<Decision>[], DifferenceSide<Decision>[]];
  if (yes.length > 0 && no.length > 0) return [together(yes), together(no)];
  // They agree about the word and not about its correction. A question has two sides, so a third correction has to wait.
  const said = [...yes, ...no];
  const [first, second] = [...new Set(said.flatMap(({ answer }) => answer?.fix ?? []))].sort(compareWords);
  if (first === undefined || second === undefined) return undefined;
  return [first, second].map((fix) => together(said.filter(({ answer }) => answer!.fix === fix))) as [DifferenceSide<Decision>, DifferenceSide<Decision>];
}

/** What only a newer program understands. Where both have something different, the choice only has to be the same for everyone. */
export function mergeExtras(a: object, b: object, base: object | undefined, known: ReadonlySet<string> = new Set()): Record<string, unknown> {
  const [x, y, before] = [a, b, base ?? {}] as Record<string, unknown>[] as [Record<string, unknown>, Record<string, unknown>, Record<string, unknown>];
  const out: Record<string, unknown> = {};
  for (const key of new Set([...Object.keys(x), ...Object.keys(y)])) {
    if (known.has(key)) continue;
    const value = pick(x[key], y[key], base && { value: before[key] }, (p, q) => fingerprint(p) === fingerprint(q), () => later(x[key], y[key]));
    if (value !== undefined) out[key] = value;
  }
  return out;
}

const KNOWN_OF_MEMBERS = new Set(['word', 'verdict', 'except', 'via']);

/**
 * Members have no "later": when two people disagree the word leaves the pattern and becomes
 * a candidate again. Exceptions add up, so no form is accepted that somebody refused.
 */
export function mergeMember(
  a: PatternMember | undefined,
  b: PatternMember | undefined,
  base: PatternMember | undefined,
  hasBase: boolean,
): { member: PatternMember | undefined; conflict: boolean } {
  const key = (m: PatternMember | undefined): string | undefined =>
    m && `${m.verdict} ${[...m.except].sort((x, y) => x - y).join()} ${m.via ?? ''}`;
  const extras = a && b ? mergeExtras(a, b, base, KNOWN_OF_MEMBERS) : {};
  const withExtras = (m: PatternMember): PatternMember => ({
    word: m.word, verdict: m.verdict, except: m.except, ...(m.via && { via: m.via }), ...extras,
  });
  if (key(a) === key(b)) return { member: a && b ? withExtras(a) : a, conflict: false };
  if (hasBase) {
    if (key(a) === key(base)) return { member: a && b ? withExtras(b) : b, conflict: false };
    if (key(b) === key(base)) return { member: a && b ? withExtras(a) : a, conflict: false };
  }
  if (a === undefined || b === undefined) return { member: a ?? b, conflict: false };
  if (a.verdict !== b.verdict) {
    if (hasBase && a.verdict === base?.verdict) return { member: withExtras(b), conflict: false };
    if (hasBase && b.verdict === base?.verdict) return { member: withExtras(a), conflict: false };
    return { member: undefined, conflict: true };
  }

  const before = new Set(base?.except);
  const withdrawn = [...before].filter((i) => !a.except.includes(i) || !b.except.includes(i));
  const except = [...new Set([...a.except, ...b.except])].filter((i) => !withdrawn.includes(i));
  const member: PatternMember = { ...extras, word: a.word, verdict: a.verdict, except: except.sort((x, y) => x - y) };
  // Looked at by a person on one side is looked at.
  if (a.via === 'bulk' && b.via === 'bulk') member.via = 'bulk';
  return { member, conflict: false };
}
