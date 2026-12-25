import type { Decision, Difference, DifferenceSide, FormOp, Pattern, PatternMember, Project, Source } from '../types.ts';
import { sha256 } from '../text/sha256.ts';
import { compareWords } from '../util.ts';
import { mergeDecision, mergeExtras, mergeMember, pick, sameRecord } from './decisions.ts';
import { differenceKey, EarlierQuestions, inFixedOrder, memberAnswer, memberOpinion, wordOpinion } from './differences.ts';
import { ProjectError } from './errors.ts';
import { fingerprint, later } from './fingerprint.ts';

/**
 * Brings the work of two people together. The result never depends on who is called `a` and
 * who `b`: wherever a choice is needed it is made from the content alone.
 */

export type MergeConflict =
  /** yes against no, or two different corrections. The word is left as "later" (or "no" without a correction), with a note. */
  | { kind: 'word'; word: string; a: Decision; b: Decision }
  /** The word was confirmed in one copy and refused in the other. It leaves the pattern and becomes a candidate again. */
  | { kind: 'member'; pattern: string; word: string; a: PatternMember; b: PatternMember }
  /** Both copies changed the same setting. `kept` is what the merged project has. */
  | { kind: 'setting'; path: string; a: unknown; b: unknown; kept: unknown }
  /** Two different texts have the same id. Both are kept, one under `renamed`. */
  | { kind: 'source'; id: string; renamed: string };

export interface MergeResult {
  /** Has the conflicts in `differences`, together with those of earlier merges. */
  project: Project;
  /** Only the new ones, sorted by kind and place. Empty when nothing needs a person. */
  conflicts: MergeConflict[];
}

type Bag = Record<string, unknown>;
type Sides<T> = { a: T; b: T; base: T | undefined };

const same = (x: unknown, y: unknown): boolean => x === y || fingerprint(x) === fingerprint(y);

/**
 * The items of both lists. What one side added comes after the item it followed there;
 * when the two sides disagree about the order of what they share, everything is sorted.
 */
function mergeOrder(a: readonly string[], b: readonly string[]): string[] {
  const inA = new Set(a);
  const inB = new Set(b);
  const sharedA = a.filter((x) => inB.has(x));
  const sharedB = b.filter((x) => inA.has(x));
  if (sharedA.some((x, i) => x !== sharedB[i])) return [...new Set([...a, ...b])].sort(compareWords);

  const out: string[] = [];
  let i = 0;
  let j = 0;
  for (const anchor of [...sharedA, undefined]) {
    const ownA: string[] = [];
    const ownB: string[] = [];
    while (i < a.length && a[i] !== anchor) ownA.push(a[i++]!);
    while (j < b.length && b[j] !== anchor) ownB.push(b[j++]!);
    out.push(...(compareWords(ownA[0] ?? '', ownB[0] ?? '') <= 0 ? [...ownA, ...ownB] : [...ownB, ...ownA]));
    if (anchor !== undefined) out.push(anchor);
    i++;
    j++;
  }
  return out;
}

/** Three-way merge of a list without duplicates: additions of both sides stay, removals of either side count. */
function mergeList<T>({ a, b, base }: Sides<readonly T[]>, keyOf: (item: T) => string = fingerprint): T[] {
  if (base && same(a, base)) return [...b];
  if (base && same(b, base)) return [...a];
  const itemsA = new Map(a.map((item) => [keyOf(item), item]));
  const itemsB = new Map(b.map((item) => [keyOf(item), item]));
  const before = new Set(base?.map(keyOf));
  return mergeOrder([...itemsA.keys()], [...itemsB.keys()])
    .filter((key) => !before.has(key) || (itemsA.has(key) && itemsB.has(key)))
    .map((key) => (itemsA.get(key) ?? itemsB.get(key))!);
}

class Merger {
  readonly conflicts: MergeConflict[] = [];
  /** Questions of earlier merges that wait on, with one more opinion. */
  readonly joined: Difference[] = [];
  readonly #earlier: EarlierQuestions;
  readonly #names: MergeNames;

  constructor(earlier: EarlierQuestions, names: MergeNames) {
    this.#earlier = earlier;
    this.#names = names;
  }

  /** Merges two flat objects key by key. `special` has the keys that need more than "whoever changed it". */
  fields<T extends object>(path: string, sides: Sides<T>, special: { [K in keyof T]?: (a: T[K], b: T[K]) => T[K] } = {}): T {
    const [a, b, base] = [sides.a, sides.b, sides.base].map((side) => (side ?? {}) as Bag) as [Bag, Bag, Bag];
    const out: Bag = {};
    for (const key of mergeOrder(Object.keys(a), Object.keys(b))) {
      const decide = (special as Record<string, ((x: unknown, y: unknown) => unknown) | undefined>)[key];
      const value = pick(a[key], b[key], sides.base && { value: base[key] }, same, () => {
        if (decide) return decide(a[key], b[key]);
        const known = this.#earlier.knownBy(`setting\0${path}${key}`, a[key], b[key], fingerprint);
        if (known) return known === 'a' ? a[key] : b[key];
        const kept = later(a[key], b[key]);
        this.conflicts.push({ kind: 'setting', path: `${path}${key}`, a: a[key], b: b[key], kept });
        return kept;
      });
      if (value !== undefined) out[key] = value;
    }
    return out as T;
  }

  words({ a, b, base }: Sides<ReadonlyMap<string, Decision>>): Map<string, Decision> {
    const out = new Map<string, Decision>();
    for (const word of [...new Set([...a.keys(), ...b.keys()])].sort(compareWords)) {
      const [x, y] = [a.get(word), b.get(word)];
      const known = this.#earlier.knownBy(`word\0${word}`, x, y, wordOpinion);
      const isNews = !known && x && y && !(base && [x, y].some((side) => sameRecord(side, base.get(word))));
      const waiting = isNews ? this.#earlier.stillOpen(word, x, y, this.#names) : undefined;
      if (waiting && x && y) {
        this.joined.push(waiting);
        const [p, q] = waiting.sides;
        const decision = mergeDecision(p.answer, q.answer, undefined, false).decision!;
        out.set(word, decision);
        // Two corrections were in question, and now somebody accepts the word.
        if (![x, y].some((side) => wordOpinion(side) === wordOpinion(decision))) this.conflicts.push({ kind: 'word', word, a: x, b: y });
        continue;
      }
      const { decision, conflict } = known
        ? { decision: known === 'a' ? x : y, conflict: false }
        : mergeDecision(x, y, base?.get(word), base !== undefined);
      if (decision !== undefined) out.set(word, decision);
      if (conflict) this.conflicts.push({ kind: 'word', word, a: x!, b: y! });
    }
    return out;
  }

  pattern({ a, b, base }: Sides<Pattern>): Pattern {
    const opKey = (op: FormOp): string => fingerprint([op.pre, op.suf]);
    const ops = mergeList({ a: a.ops, b: b.ops, base: base?.ops }, opKey);
    const position = new Map(ops.map((op, i) => [opKey(op), i]));

    /** A side's members with exceptions counted in the merged list of forms. */
    const translate = (side: Pattern): Map<string, PatternMember> => {
      const to = side.ops.map((op) => position.get(opKey(op)));
      return new Map(side.members.map((m) => [
        m.word, { ...m, except: m.except.map((i) => to[i]).filter((i) => i !== undefined) },
      ]));
    };
    const missingFrom = (side: Pattern): number[] => {
      const known = new Set(side.ops.map(opKey));
      return ops.flatMap((op, i) => (known.has(opKey(op)) ? [] : [i]));
    };
    const [inA, inB] = [translate(a), translate(b)];
    const inBase = base && translate(base);
    const [newToA, newToB] = [missingFrom(a), missingFrom(b)];

    const members: PatternMember[] = [];
    for (const word of [...new Set([...inA.keys(), ...inB.keys()])].sort(compareWords)) {
      const [x, y] = [inA.get(word), inB.get(word)];
      const known = this.#earlier.knownBy(`member\0${a.id}\0${word}`, x, y, memberOpinion);
      const { member, conflict } = known
        ? { member: known === 'a' ? x : y, conflict: false }
        : mergeMember(x, y, inBase?.get(word), base !== undefined);
      if (conflict) this.conflicts.push({ kind: 'member', pattern: a.id, word, a: x!, b: y! });
      if (member === undefined) continue;
      // A form that only the other side taught was never shown for this word, so nobody confirmed it.
      const unseen = member.verdict === 'no' ? [] : x === undefined ? newToB : y === undefined ? newToA : [];
      members.push({ ...member, except: [...new Set([...member.except, ...unseen])].sort((i, j) => i - j) });
    }

    const { ops: _a, members: _b, example: exampleA, ...restA } = a;
    const { ops: _c, members: _d, example: exampleB, ...restB } = b;
    const rest = this.fields<Bag>(`patterns/${a.id}.`, { a: restA, b: restB, base: base as Bag | undefined }, {
      // When in doubt a pattern stays off: fewer words is the safer mistake.
      enabled: () => false,
    });
    const example = this.fields(`patterns/${a.id}.example.`, { a: exampleA, b: exampleB, base: base?.example }, {
      forms: (x, y) => mergeList({ a: x, b: y, base: base?.example.forms }),
    });
    return { ...(rest as unknown as Pattern), example, ops, members };
  }
}

/* ---------- what is left for people to settle ---------- */

/** Which files the two copies came from, for the people who settle the differences. */
export interface MergeNames {
  a?: string;
  b?: string;
}

function asDifference(conflict: MergeConflict, { patterns }: Project, names: MergeNames): Difference[] {
  const sides = <T>(a: T, b: T): [DifferenceSide<T>, DifferenceSide<T>] => {
    const side = (from: string | undefined, answer: T): DifferenceSide<T> => ({
      ...(from !== undefined && { from }), ...(answer !== undefined && { answer }),
    });
    return inFixedOrder([side(names.a, a), side(names.b, b)]);
  };
  switch (conflict.kind) {
    case 'word':
      return [{ kind: 'word', word: conflict.word, sides: sides(conflict.a, conflict.b) }];
    case 'member': {
      const pattern = patterns.find(({ id }) => id === conflict.pattern)!;
      return [{ kind: 'member', pattern: pattern.id, word: conflict.word, sides: sides(memberAnswer(pattern, conflict.a), memberAnswer(pattern, conflict.b)) }];
    }
    case 'setting':
      // Of a text only one version stays, and a hash alone is nothing to choose from.
      return /^sources\/.*\.text$/s.test(conflict.path) ? [] : [{ kind: 'setting', path: conflict.path, sides: sides(conflict.a, conflict.b) }];
    case 'source':
      return [{ ...conflict }];
  }
}

/* ---------- making ids mean the same on both sides ---------- */

function renameInDifferences(differences: Difference[] | undefined, list: 'sources' | 'patterns', from: string, to: string): Pick<Project, 'differences'> {
  if (differences === undefined) return {};
  const prefix = `${list}/${from}.`;
  return {
    differences: differences.map((difference) => {
      if (difference.kind === 'member' && list === 'patterns' && difference.pattern === from) return { ...difference, pattern: to };
      if (difference.kind === 'setting' && difference.path.startsWith(prefix)) return { ...difference, path: `${list}/${to}.${difference.path.slice(prefix.length)}` };
      return difference;
    }),
  };
}

function renameSource(project: Project, from: string, to: string): Project {
  return {
    ...project,
    ...renameInDifferences(project.differences, 'sources', from, to),
    sources: project.sources.map((s) => (s.id === from ? { ...s, id: to } : s)),
    clean: {
      ...project.clean,
      excludedLines: project.clean.excludedLines.map((key) =>
        key.slice(0, key.lastIndexOf(':')) === from ? to + key.slice(key.lastIndexOf(':')) : key,
      ),
    },
  };
}

function alignSources(a: Project, b: Project, base: Project | undefined, conflicts: MergeConflict[]): [Project, Project] {
  const known = new Set(base?.sources.map((s) => s.id));

  // The same id for different texts: two people both called their first text "story".
  for (const { id, sha256 } of a.sources) {
    const twin = b.sources.find((s) => s.id === id);
    if (known.has(id) || twin === undefined || twin.sha256 === sha256) continue;
    const moved = compareWords(sha256, twin.sha256) > 0 ? sha256 : twin.sha256;
    const renamed = `${id}-${moved.slice(0, 8)}`;
    if (moved === sha256) a = renameSource(a, id, renamed);
    else b = renameSource(b, id, renamed);
    conflicts.push({ kind: 'source', id, renamed });
  }

  // Different ids for the same text: both imported the same file. Counting it twice would be wrong.
  const idOf = new Map(b.sources.filter((s) => s.sha256 !== '').map((s) => [s.sha256, s.id]));
  for (const { id, sha256 } of a.sources) {
    const twin = idOf.get(sha256);
    if (twin === undefined || twin === id || known.has(id) || known.has(twin)) continue;
    const [keep, drop] = compareWords(id, twin) < 0 ? [id, twin] : [twin, id];
    if (drop === id && !a.sources.some((s) => s.id === keep)) a = renameSource(a, drop, keep);
    if (drop === twin && !b.sources.some((s) => s.id === keep)) b = renameSource(b, drop, keep);
  }
  return [a, b];
}

/** Two people taught different patterns that happen to have the same id: one of them gets a new id. */
function alignPatterns(a: Project, b: Project, base: Project | undefined): [Project, Project] {
  const known = new Set(base?.patterns.map((p) => p.id));
  const rename = (project: Project, from: string, to: string): Project => ({
    ...project,
    ...renameInDifferences(project.differences, 'patterns', from, to),
    patterns: project.patterns.map((p) => (p.id === from ? { ...p, id: to } : p)),
  });
  for (const pattern of a.patterns) {
    const twin = b.patterns.find((p) => p.id === pattern.id);
    if (twin === undefined || known.has(pattern.id) || twin.example.base === pattern.example.base) continue;
    const moved = compareWords(pattern.example.base, twin.example.base) > 0 ? pattern : twin;
    const id = `${pattern.id}-${sha256(moved.example.base).slice(0, 6)}`;
    if (moved === pattern) a = rename(a, pattern.id, id);
    else b = rename(b, twin.id, id);
  }
  return [a, b];
}

/* ---------- counts of texts that are not there ---------- */

function mergeCounts(a: Project, b: Project, base: Project | undefined, sources: readonly Source[]): Map<string, number> | undefined {
  // Together the two copies may have every text again. Counts from before would only be out of date.
  if (sources.length > 0 && sources.every((s) => s.text !== undefined)) return undefined;
  const [x, y] = [a.sharedCounts, b.sharedCounts];
  if (x === undefined || y === undefined) return x ?? y;

  const before = base?.sharedCounts;
  const counts = new Map<string, number>();
  for (const word of [...new Set([...x.keys(), ...y.keys()])].sort(compareWords)) {
    const [m, n, o] = [x.get(word) ?? 0, y.get(word) ?? 0, before?.get(word) ?? 0];
    // With an ancestor both changes add up. Without one the overlap is unknown, and the larger number is certain.
    const count = before ? m + n - o : Math.max(m, n);
    if (count > 0) counts.set(word, count);
  }
  return counts;
}

/* ---------- everything together ---------- */

function newerVersion(a: string, b: string): string {
  const [x, y] = [a, b].map((version) => version.split('.').map(Number)) as [number[], number[]];
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const difference = (x[i] ?? 0) - (y[i] ?? 0);
    if (difference !== 0 && !Number.isNaN(difference)) return difference > 0 ? a : b;
  }
  return later(a, b);
}

/** Neither input is changed. `base` is the last state both copies had in common, when there is one. */
export function mergeProjects(a: Project, b: Project, base?: Project, names: MergeNames = {}): MergeResult {
  if (base === undefined && a.language.tag !== b.language.tag) {
    throw new ProjectError(
      'different-language',
      `These projects are for different languages (${a.language.tag} and ${b.language.tag}), so they cannot be merged.`,
    );
  }
  const renamed: MergeConflict[] = [];
  [a, b] = alignSources(a, b, base, renamed);
  [a, b] = alignPatterns(a, b, base);
  const earlier = new EarlierQuestions(a, b);
  const merger = new Merger(earlier, names);
  merger.conflicts.push(...renamed.filter((conflict) => conflict.kind === 'source' && !earlier.has(differenceKey(conflict))));
  const byId = <T extends { id: string }>(list: readonly T[] | undefined, id: string): T | undefined => list?.find((x) => x.id === id);
  const ids = (list: readonly { id: string }[]): string[] => list.map((x) => x.id);
  /** Something only one side still has: untouched means the other side deleted it, changed means it stays. */
  const survives = <T extends { id: string }>(only: T, before: T | undefined): T[] =>
    before !== undefined && same(only, before) ? [] : [only];

  // An order that only one side changed is kept; ids that side does not have follow in the merged order.
  const [idsA, idsB, idsBase] = [ids(a.sources), ids(b.sources), base && ids(base.sources)];
  const reordered = idsBase === undefined ? [] : same(idsA, idsBase) ? idsB : same(idsB, idsBase) ? idsA : [];
  const sources = [...new Set([...reordered, ...mergeOrder(idsA, idsB)])].flatMap((id): Source[] => {
    const [x, y] = [byId(a.sources, id), byId(b.sources, id)];
    if (x === undefined || y === undefined) return survives((x ?? y)!, byId(base?.sources, id));
    // Text, hash and length belong together, so they are taken from one side as a whole.
    const content = ({ text, sha256, words }: Source): Bag => ({ text, sha256, words });
    const before = byId(base?.sources, id);
    const from = pick(x, y, before && { value: before }, (p, q) => p?.sha256 === q?.sha256, () => {
      const kept = later(x.sha256, y.sha256);
      merger.conflicts.push({ kind: 'setting', path: `sources/${id}.text`, a: x.sha256, b: y.sha256, kept });
      return kept === x.sha256 ? x : y;
    });
    const text = from.text ?? (x.sha256 === y.sha256 ? y.text : undefined);
    const details = merger.fields<Bag>(`sources/${id}.`, {
      a: { ...x, ...content(from) }, b: { ...y, ...content(from) }, base: before && { ...before, ...content(from) },
    }, {
      // Permission to share is needed from everybody.
      shareText: () => false,
    });
    const { text: _, ...rest } = details as unknown as Source;
    return [text === undefined ? rest : { ...rest, text }];
  });

  const patterns = [...new Set([...ids(a.patterns), ...ids(b.patterns)])].sort(compareWords).flatMap((id): Pattern[] => {
    const [x, y, before] = [byId(a.patterns, id), byId(b.patterns, id), byId(base?.patterns, id)];
    return x && y ? [merger.pattern({ a: x, b: y, base: before })] : survives((x ?? y)!, before);
  });

  const { language, info, clean, review, sources: _s, decisions: _d, patterns: _p, sharedCounts: _c, differences: _f, differencesMore: moreA, report: _r, ...restA } = a;
  const { language: _l, info: _i, clean: _cl, review: _rv, sources: _s2, decisions: _d2, patterns: _p2, sharedCounts: _c2, differences: _f2, differencesMore: moreB, report: _r2, ...restB } = b;
  const project: Project = {
    ...(merger.fields<Bag>('', { a: restA, b: restB, base: base as Bag | undefined }, { version: (x, y) => newerVersion(x as string, y as string) }) as unknown as Project),
    language: merger.fields('language.', { a: language, b: b.language, base: base?.language }, {
      knownLetters: (x, y) => mergeList({ a: x ?? [], b: y ?? [], base: base?.language.knownLetters }),
    }),
    info: merger.fields('info.', { a: info, b: b.info, base: base?.info }, {
      authors: (x, y) => mergeList({ a: x, b: y, base: base?.info.authors }),
      version: newerVersion,
    }),
    clean: merger.fields('clean.', { a: clean, b: b.clean, base: base?.clean }, {
      replacements: (x, y) => mergeList({ a: x, b: y, base: base?.clean.replacements }),
      excludedLines: (x, y) => mergeList({ a: x, b: y, base: base?.clean.excludedLines }),
    }),
    review: merger.fields('review.', { a: review, b: b.review, base: base?.review }),
    sources,
    decisions: merger.words({ a: a.decisions, b: b.decisions, base: base?.decisions }),
    patterns,
  };
  const counts = mergeCounts(a, b, base, sources);
  if (counts !== undefined) project.sharedCounts = counts;
  // A report measured one of the two copies, not the result.
  if (a.report && same(a.report, b.report)) project.report = a.report;

  const place = (c: MergeConflict): string =>
    c.kind === 'word' ? c.word : c.kind === 'member' ? `${c.pattern} ${c.word}` : c.kind === 'setting' ? c.path : c.id;
  merger.conflicts.sort((x, y) => compareWords(x.kind, y.kind) || compareWords(place(x), place(y)));
  const differences = earlier.with([...merger.conflicts.flatMap((conflict) => asDifference(conflict, project, names)), ...merger.joined]);
  if (differences.length > 0) project.differences = differences;
  if (moreA || moreB) project.differencesMore = mergeExtras(moreA ?? {}, moreB ?? {}, base && (base.differencesMore ?? {}));
  return { project, conflicts: merger.conflicts };
}
