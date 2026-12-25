import type { Decision, Difference, DifferenceSide, MemberAnswer, Pattern, PatternMember, Project } from '../types.ts';
import { applyOp } from '../patterns/ops.ts';
import { compareWords } from '../util.ts';
import { joinOpinions, mergeDecision } from './decisions.ts';
import { fingerprint, later } from './fingerprint.ts';

/** What two merged copies disagreed about: finding what is still open, and settling it. */

/** The same for the same question, whoever asks it. */
export function differenceKey(difference: Difference): string {
  switch (difference.kind) {
    case 'word': return `word\0${difference.word}`;
    case 'member': return `member\0${difference.pattern}\0${difference.word}`;
    case 'setting': return `setting\0${difference.path}`;
    case 'source': return `source\0${difference.id}`;
    // From a newer version of the program. Kept, but nobody can be asked about it here.
    default: return `unknown\0${fingerprint(difference)}`;
  }
}

/** What two answers have to have in common to be the same: who gave them, and when, does not matter. */
export const wordOpinion = ({ verdict, fix = '' }: Decision): string => `${verdict} ${fix}`;
export const memberOpinion = ({ verdict }: { verdict: string }): string => verdict;

export function memberAnswer({ ops }: Pattern, { word, verdict, except }: PatternMember): MemberAnswer {
  const forms = verdict === 'no' ? [] : ops.flatMap((op, i) => (except.includes(i) ? [] : applyOp(word, op) ?? []));
  return { verdict, forms };
}

/** Puts the sides into an order that does not depend on who merged whom. */
export function inFixedOrder<T>(sides: [DifferenceSide<T>, DifferenceSide<T>]): [DifferenceSide<T>, DifferenceSide<T>] {
  const [x, y] = sides;
  return compareWords(fingerprint(x.answer), fingerprint(y.answer)) <= 0 ? [x, y] : [y, x];
}

type Bag = Record<string, unknown>;

/** Finds the place that a path such as "info.title" or "patterns/plural.name" speaks of. */
function reach(project: Project, path: string): { value: unknown; put: (value: unknown) => Project } | undefined {
  const inside = (holder: object, key: string, put: (next: never) => Project) => ({
    value: (holder as Bag)[key],
    put: (value: unknown): Project => {
      const { [key]: _, ...rest } = holder as Bag;
      return put((value === undefined ? rest : { ...holder, [key]: value }) as never);
    },
  });
  for (const part of ['language', 'info', 'clean', 'review'] as const) {
    if (path.startsWith(`${part}.`)) return inside(project[part], path.slice(part.length + 1), (next) => ({ ...project, [part]: next }));
  }
  for (const list of ['patterns', 'sources'] as const) {
    if (!path.startsWith(`${list}/`)) continue;
    // An id may itself contain a dot, so the longest one that fits is meant.
    const [item] = (project[list] as { id: string }[]).filter(({ id }) => path.startsWith(`${list}/${id}.`)).sort((a, b) => b.id.length - a.id.length);
    if (item === undefined) return undefined;
    const replace = (next: object): Project => ({ ...project, [list]: (project[list] as object[]).map((other) => (other === item ? next : other)) });
    const key = path.slice(`${list}/${item.id}.`.length);
    if (list === 'patterns' && key.startsWith('example.')) {
      return inside((item as Pattern).example, key.slice('example.'.length), (example) => replace({ ...item, example }));
    }
    return inside(item, key, replace);
  }
  return inside(project, path, (next) => next);
}

/**
 * A difference is open as long as the project still has what the merge left there. Whoever decides about the word in
 * any other way settles it too.
 */
export function isOpen(project: Project, difference: Difference): boolean {
  if (difference.settled) return false;
  switch (difference.kind) {
    case 'word': {
      const [x, y] = difference.sides;
      const now = project.decisions.get(difference.word);
      const left = mergeDecision(x.answer, y.answer, undefined, false).decision;
      return now !== undefined && left !== undefined && wordOpinion(now) === wordOpinion(left);
    }
    case 'member': {
      const pattern = project.patterns.find(({ id }) => id === difference.pattern);
      return pattern !== undefined && !pattern.members.some(({ word }) => word === difference.word);
    }
    case 'setting': {
      const [x, y] = difference.sides;
      const place = reach(project, difference.path);
      return place !== undefined && fingerprint(place.value) === fingerprint(later(x.answer, y.answer));
    }
    case 'source':
      return [difference.id, difference.renamed].every((id) => project.sources.some((source) => source.id === id));
    default:
      return false;
  }
}

/** What still waits for somebody: words first, then members of patterns, settings and texts. */
export function openDifferences(project: Project): Difference[] {
  const order: Difference['kind'][] = ['word', 'member', 'setting', 'source'];
  return (project.differences ?? [])
    .filter((difference) => isOpen(project, difference))
    .sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind) || compareWords(differenceKey(a), differenceKey(b)));
}

/** For texts, 0 keeps only the one that has the id, 1 only the renamed one. */
export type DifferenceChoice = 0 | 1 | 'both';

/**
 * The project with the chosen answers. `signature` says who settles them, and when; without it an answer stays that
 * of the person who gave it.
 */
export function settleDifferences(
  project: Project,
  choices: readonly (readonly [Difference, DifferenceChoice])[],
  signature?: Pick<Decision, 'by' | 'at'>,
): Project {
  const settled = new Set(choices.map(([difference]) => differenceKey(difference)));
  const decisions = new Map(project.decisions);
  const members = new Map<string, Map<string, PatternMember>>();
  let next: Project = {
    ...project,
    differences: project.differences?.map((difference) => (settled.has(differenceKey(difference)) ? { ...difference, settled: true } : difference)),
  };

  for (const [difference, choice] of choices) {
    if (choice === 'both') continue;
    if (difference.kind === 'word') {
      const { word, sides } = difference;
      const { by: _by, at: _at, note: _note, ...left } = decisions.get(word) ?? { word };
      const { by, at, ...answer } = sides[choice].answer!;
      const who = signature ?? { ...(by !== undefined && { by }), ...(at !== undefined && { at }) };
      decisions.set(word, { ...left, ...answer, ...who, word });
    } else if (difference.kind === 'member') {
      const pattern = project.patterns.find(({ id }) => id === difference.pattern);
      if (!pattern) continue;
      if (!members.has(pattern.id)) members.set(pattern.id, new Map(pattern.members.map((member) => [member.word, member])));
      members.get(pattern.id)!.set(difference.word, asMember(pattern, difference.word, difference.sides[choice].answer!));
    } else if (difference.kind === 'setting') {
      next = reach(next, difference.path)?.put(difference.sides[choice].answer) ?? next;
    } else if (difference.kind === 'source') {
      next = withoutText(next, choice === 0 ? difference.renamed : difference.id);
    }
  }

  if (choices.some(([{ kind }]) => kind === 'word')) next.decisions = decisions;
  if (members.size > 0) {
    next.patterns = next.patterns.map((pattern) => {
      const changed = members.get(pattern.id);
      return changed ? { ...pattern, members: [...changed.values()].sort((a, b) => compareWords(a.word, b.word)) } : pattern;
    });
  }
  return next;
}

export function settleDifference(project: Project, difference: Difference, choice: DifferenceChoice, signature?: Pick<Decision, 'by' | 'at'>): Project {
  return settleDifferences(project, [[difference, choice]], signature);
}

function asMember({ ops }: Pattern, word: string, { verdict, forms }: MemberAnswer): PatternMember {
  // A form that was taught since then has not been confirmed for this word by either of the two.
  const except = verdict === 'no' ? [] : ops.flatMap((op, i) => {
    const form = applyOp(word, op);
    return form === null || forms.includes(form) ? [] : [i];
  });
  return { word, verdict, except };
}

function withoutText(project: Project, dropped: string): Project {
  return {
    ...project,
    sources: project.sources.filter(({ id }) => id !== dropped),
    clean: { ...project.clean, excludedLines: project.clean.excludedLines.filter((line) => line.slice(0, line.lastIndexOf(':')) !== dropped) },
  };
}

/** What earlier merges asked already, so that merging the same copy again does not ask everything once more. */
export class EarlierQuestions {
  readonly #a: Project;
  readonly #b: Project;
  readonly #inA: Map<string, Difference>;
  readonly #inB: Map<string, Difference>;

  constructor(a: Project, b: Project) {
    const byKey = ({ differences = [] }: Project) => new Map(differences.map((difference) => [differenceKey(difference), difference]));
    [this.#a, this.#b] = [a, b];
    [this.#inA, this.#inB] = [byKey(a), byKey(b)];
  }

  /**
   * The side whose state counts, if one of them knows more about the question than the other: it was settled there,
   * or it waits there and the other side brings nothing new. `x` and `y` are what the two sides have now.
   */
  knownBy<T>(key: string, x: T | undefined, y: T | undefined, opinion: (answer: T) => string): 'a' | 'b' | undefined {
    const [p, q] = [this.#inA.get(key), this.#inB.get(key)];
    const isAnswer = (difference: Difference, answer: T | undefined) =>
      answer !== undefined && 'sides' in difference && difference.sides.some((side) => side.answer !== undefined && opinion(side.answer as T) === opinion(answer));
    if (p && this.#outweighs(this.#a, p, x, q && isOpen(this.#b, q)) && (q || isAnswer(p, y))) return 'a';
    if (q && this.#outweighs(this.#b, q, y, p && isOpen(this.#a, p)) && (p || isAnswer(q, x))) return 'b';
    return undefined;
  }

  /**
   * The question about a word as it stands after both copies, if it is still open in one of them and the other brings
   * something. `x` and `y` are what the two say now, `names` where they came from.
   */
  stillOpen(word: string, x: Decision | undefined, y: Decision | undefined, names: { a?: string; b?: string }): Extract<Difference, { kind: 'word' }> | undefined {
    const opinions = (project: Project, difference: Difference | undefined, answer: Decision | undefined, from: string | undefined) => {
      if (difference?.kind === 'word' && isOpen(project, difference)) return { open: difference, sides: difference.sides };
      return { open: undefined, sides: answer ? [{ ...(from !== undefined && { from }), answer }] : [] };
    };
    const inA = opinions(this.#a, this.#inA.get(`word\0${word}`), x, names.a);
    const inB = opinions(this.#b, this.#inB.get(`word\0${word}`), y, names.b);
    if (!inA.open && !inB.open) return undefined;
    const sides = joinOpinions([...inA.sides, ...inB.sides]);
    return sides && { ...inA.open, ...inB.open, kind: 'word', word, sides: inFixedOrder(sides) };
  }

  has(key: string): boolean {
    return this.#inA.has(key) || this.#inB.has(key);
  }

  /** The questions of both copies together with the new ones, each once. */
  with(asked: readonly Difference[]): Difference[] {
    const all = new Map<string, Difference>();
    for (const [key, p] of this.#inA) {
      const q = this.#inB.get(key);
      const [settledA, settledB] = [!isOpen(this.#a, p), q !== undefined && !isOpen(this.#b, q)];
      all.set(key, q === undefined || settledA !== settledB ? (settledB ? q! : p) : later(p, q));
    }
    for (const [key, q] of this.#inB) if (!all.has(key)) all.set(key, q);
    for (const difference of asked) all.set(differenceKey(difference), difference);
    return [...all].sort(([x], [y]) => compareWords(x, y)).map(([, difference]) => difference);
  }

  /** `otherIsOpen` is undefined when the other side has never heard of the question. */
  #outweighs(project: Project, difference: Difference, answer: unknown, otherIsOpen: boolean | undefined): boolean {
    const open = isOpen(project, difference);
    // Settled by taking the answer away altogether: then it is as if nobody had said anything.
    if (!open && answer === undefined) return false;
    return otherIsOpen === undefined || (otherIsOpen && !open);
  }
}
