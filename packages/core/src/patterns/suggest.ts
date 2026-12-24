import type { EndingSuggestion, FormOp, Lexicon, Pattern, WordState } from '../types.ts';
import { compareWords, lowerCase, type Casing } from '../util.ts';
import { refusedEntries } from './candidates.ts';
import { letters } from './letters.ts';
import { learn, roundScore } from './model.ts';
import { backwards, letterAt, neighboursAt, prepareIndex, wordLength, type PatternIndex } from './word-index.ts';

export interface SuggestOptions {
  /** `language.casing`. Default "default". */
  casing?: Casing;
  /** Patterns the user already has: their endings are not suggested again. */
  patterns?: readonly Pick<Pattern, 'ops'>[];
  /** Default 20. */
  limit?: number;
}

/** Longest beginning or ending that is looked for, in letters, and longest pair of endings that replace each other. */
const LONGEST_ADDED = 6;
const LONGEST_SWAPPED = 3;
/** Neighbours looked at per word. Only the shortest stems have more, and those are mostly chance. */
const MAX_NEIGHBOURS = 300;
/** Fewer different surroundings than this, and it is more likely one word in many compounds than an ending. */
const FEWEST_CONTEXTS = 4;
const LEAST_LIFT = 2;
/** A swap is harder to judge than a plain ending, so it has to be the clearer case to come first. */
const SWAP_SHARE = 0.5;
const EXAMPLES = 6;
const DOUBTFUL = 3;
/** Below this score, half of all pairs are accidents; above it one in ten (checked against treebanks). */
const DOUBT = 0.8;

/** A possible op, and how strongly the word list speaks for it. */
interface Finding {
  atEnd: boolean;
  strip: string;
  add: string;
  score: number;
}

/**
 * Beginnings and endings the text itself suggests, best first: strings that come off far more words, leaving
 * another word of the text, than strings of their length usually do. Nothing is applied; the user decides.
 */
export function suggestEndings(
  lexicon: Lexicon,
  states: readonly WordState[],
  options: SuggestOptions = {},
): EndingSuggestion[] {
  const { casing = 'default', patterns = [], limit = 20 } = options;
  const index = prepareIndex(lexicon);
  const refused = refusedEntries(states);
  const known = new Set(patterns.flatMap(({ ops }) => ops.map((op) => opKey(op, casing))));

  const ends = shorterWords(index, true, refused);
  const starts = shorterWords(index, false, refused);
  const endings = countAdded(index, true, refused, ends);
  const beginnings = countAdded(index, false, refused, starts);
  const findings = [
    ...rateAdded(endings, beginnings, true),
    ...rateAdded(beginnings, endings, false),
    ...findSwapped(index, true, refused, ends, lexicon),
    ...findSwapped(index, false, refused, starts, lexicon),
  ];
  return findings
    .map((finding) => ({ ...finding, score: roundScore(finding.score) }))
    .filter((finding) => !known.has(opKey(toOp(finding), casing)))
    .sort((a, b) => b.score - a.score || compareWords(a.add, b.add) || compareWords(a.strip, b.strip))
    .slice(0, limit)
    .map((finding) => withExamples(finding, lexicon, casing, refused));
}

function toOp({ atEnd, strip, add }: Finding): FormOp {
  const none = { strip: '', add: '' };
  return atEnd ? { pre: none, suf: { strip, add } } : { pre: { strip, add }, suf: none };
}

function opKey({ pre, suf }: FormOp, casing: Casing): string {
  return [pre.strip, pre.add, suf.strip, suf.add].map((part) => lowerCase(part, casing)).join('\0');
}

interface AddedCount {
  /** The beginning or ending; how many words have it, and how many of those are a word without it too. */
  text: string;
  length: number;
  alike: number;
  pairs: number;
  /** Different letters met at the cut, three at a time. */
  contexts: number;
  /** Pairs with a word in between, like ev, evler, evlerde. */
  stepped: number;
}

/** Counts every string of up to six letters at one side of the words. Runs over sorted words, so it needs no tables. */
function countAdded(
  index: PatternIndex,
  atEnd: boolean,
  refused: Uint8Array | null,
  bases: Uint8Array,
): AddedCount[] {
  const shortest = shortestStem(index);
  // Words with the same ending stand together when they are sorted from their last letter on.
  const { ids, texts } = neighboursAt(index, !atEnd);
  const counts: AddedCount[] = [];
  for (let length = 1; length <= LONGEST_ADDED; length++) {
    let run: AddedCount | undefined;
    let start = '';
    let context = '';
    ids.forEach((id, i) => {
      if (refused?.[id] || wordLength(index, id) < length + shortest) return;
      const text = texts[i]!;
      const cut = unitsOf(index, id, length, atEnd);
      if (!run || start.length !== cut || !text.startsWith(start)) {
        start = text.slice(0, cut);
        context = '';
        run = { text: atEnd ? backwards(start) : start, length, alike: 0, pairs: 0, contexts: 0, stepped: 0 };
        counts.push(run);
      }
      run.alike++;
      if ((bases[id]! & (1 << length)) === 0) return;
      run.pairs++;
      if ((bases[id]! & ((1 << length) - 1)) !== 0) run.stepped++;
      const here = text.slice(cut, cut + 3);
      if (here !== context) run.contexts++;
      context = here;
    });
  }
  return counts;
}

/** Bit `k` of a word's number is set when taking `k` letters off leaves a word. */
function shorterWords(index: PatternIndex, atEnd: boolean, refused: Uint8Array | null): Uint8Array {
  const { ids, texts } = neighboursAt(index, atEnd);
  const result = new Uint8Array(ids.length);
  const open: number[] = [];
  ids.forEach((id, i) => {
    while (open.length > 0 && !texts[i]!.startsWith(texts[open.at(-1)!]!)) open.pop();
    // The longest one is on top, and once one is too short, so are all below it.
    for (let k = open.length - 1; k >= 0; k--) {
      const other = open[k]!;
      const added = wordLength(index, id) - wordLength(index, ids[other]!);
      if (added > LONGEST_ADDED) break;
      const whole = unitsOf(index, id, added, atEnd) === texts[i]!.length - texts[other]!.length;
      if (added >= 1 && whole) result[id]! |= 1 << added;
    }
    if (!refused?.[id]) open.push(i);
  });
  return result;
}

/**
 * How often a string comes off a word and leaves a word, compared with the usual string of its length: most
 * strings are no endings, so their median shows what chance does. The calmer side of the word sets the measure,
 * because in a language full of endings even the median of the endings is not chance any more.
 */
function rateAdded(side: AddedCount[], otherSide: AddedCount[], atEnd: boolean): Finding[] {
  const chance = Array.from({ length: LONGEST_ADDED + 1 }, (_, length) =>
    Math.min(usualRate(side, length), usualRate(otherSide, length)),
  );
  return side.flatMap(({ text, length, alike, pairs, contexts, stepped }) => {
    const lift = pairs / alike / chance[length]!;
    if (contexts < FEWEST_CONTEXTS || lift < LEAST_LIFT || !/\p{L}/u.test(text)) return [];
    // evlerde is better explained by two endings than by one.
    const score = weigh(contexts, lift) * (1 - stepped / pairs / 2);
    return [{ atEnd, strip: '', add: text, score }];
  });
}

function usualRate(counts: AddedCount[], length: number): number {
  const rates = counts.filter((c) => c.length === length && c.alike >= 10).map((c) => c.pairs / c.alike);
  rates.sort((a, b) => a - b);
  return Math.max(0.02, rates[rates.length >> 1] ?? 0.1);
}

/** Log-likelihood ratio: grows with the evidence and with how far it is from chance. */
function weigh(contexts: number, lift: number): number {
  return contexts * (Math.log(lift) - 1 + 1 / lift);
}

interface Swap {
  /** Two endings, as numbers from `edgeCode`. */
  a: number;
  b: number;
  pairs: number;
  contexts: Set<number>;
  /** Above zero when the words with `a` are the more frequent ones. */
  lean: number;
}

/**
 * Endings that take each other's place, like those of hablar and hablo: the words share a stem that is no word
 * itself, and differ in up to three letters. In many languages this is how most endings work.
 */
function findSwapped(
  index: PatternIndex,
  atEnd: boolean,
  refused: Uint8Array | null,
  bases: Uint8Array,
  lexicon: Lexicon,
): Finding[] {
  const { having, words } = countEdges(index, atEnd, refused);
  // By chance, two endings would meet on the same stem in proportion to the number of words that have them.
  const share = (swap: Swap): number => swap.pairs / ((having.get(swap.a)! * having.get(swap.b)!) / words);
  const swaps = countSwaps(index, atEnd, refused, bases, lexicon).filter((swap) => swap.contexts.size >= FEWEST_CONTEXTS);
  const shares = swaps.map(share).sort((a, b) => a - b);
  // Endings that have nothing to do with each other come out near 1. In a small text most swaps found may be real,
  // and their median must not pass for chance.
  const chance = Math.min(1, shares[shares.length >> 1] ?? 1);

  const scored = swaps.flatMap((swap) => {
    const lift = share(swap) / chance;
    if (lift < LEAST_LIFT) return [];
    const [base, form] = roundScore(swap.lean) >= 0 ? [swap.a, swap.b] : [swap.b, swap.a];
    return [{ base, form, score: SWAP_SHARE * weigh(swap.contexts.size, lift) }];
  });

  // -ar, -o, -as and -aba all replace each other. One of them, the one that explains most, serves as base for the rest.
  const reach = new Map<number, number>();
  const best = new Map<number, number>();
  for (const { base, form, score } of scored) {
    reach.set(base, (reach.get(base) ?? 0) + score);
    best.set(form, Math.max(best.get(form) ?? 0, score));
  }
  const chosen = new Map<number, (typeof scored)[number]>();
  for (const candidate of scored) {
    const rival = chosen.get(candidate.form);
    if (candidate.score < best.get(candidate.form)! / 2) continue;
    if (!rival || reach.get(candidate.base)! > reach.get(rival.base)!) chosen.set(candidate.form, candidate);
  }
  const letter = [...index.alphabet.keys()];
  const text = (code: number): string => edgeText(code, letter, atEnd);
  return [...chosen.values()].map(({ base, form, score }) => ({ atEnd, strip: text(base), add: text(form), score }));
}

function countSwaps(
  index: PatternIndex,
  atEnd: boolean,
  refused: Uint8Array | null,
  bases: Uint8Array,
  { entries }: Lexicon,
): Swap[] {
  const shortest = shortestStem(index);
  const { ids, shared } = neighboursAt(index, atEnd);
  const swaps = new Map<number, Map<number, Swap>>();
  ids.forEach((first, i) => {
    if (refused?.[first]) return;
    const length = wordLength(index, first);
    let stem = length;
    for (let j = i + 1; j < ids.length && j < i + MAX_NEIGHBOURS; j++) {
      stem = Math.min(stem, shared[j - 1]!);
      if (stem < shortest || length - stem > LONGEST_SWAPPED) return;
      const second = ids[j]!;
      const longer = Math.max(length, wordLength(index, second)) - stem;
      if (stem === length || longer > LONGEST_SWAPPED || longer >= stem || refused?.[second]) continue;
      // When the stem is a word, both words are simply that word with something added.
      if (bases[first]! & (1 << (length - stem))) continue;
      let a = edgeCode(index, first, stem, atEnd);
      let b = edgeCode(index, second, stem, atEnd);
      let lean = Math.log(entries[first]!.count / entries[second]!.count);
      if (a > b) [a, b, lean] = [b, a, -lean];
      let row = swaps.get(a);
      if (!row) swaps.set(a, (row = new Map()));
      let swap = row.get(b);
      if (!swap) row.set(b, (swap = { a, b, pairs: 0, contexts: new Set(), lean: 0 }));
      swap.pairs++;
      swap.lean += lean;
      swap.contexts.add(letterAt(index, first, stem - 1, atEnd) * CODES + letterAt(index, first, stem - 2, atEnd));
    }
  });
  return [...swaps.values()].flatMap((row) => [...row.values()]);
}

/** How many words have each beginning or ending of one to three letters. */
function countEdges(index: PatternIndex, atEnd: boolean, refused: Uint8Array | null) {
  const shortest = shortestStem(index);
  const having = new Map<number, number>();
  let words = 0;
  for (let id = 0; id < index.keys.length; id++) {
    if (refused?.[id]) continue;
    words++;
    const length = wordLength(index, id);
    for (let size = 1; size <= LONGEST_SWAPPED && length - size >= shortest; size++) {
      const code = edgeCode(index, id, length - size, atEnd);
      having.set(code, (having.get(code) ?? 0) + 1);
    }
  }
  return { having, words };
}

const CODES = 0x10000;

/** The letters beyond the stem packed into one number; up to three fit exactly. */
function edgeCode(index: PatternIndex, id: number, stem: number, atEnd: boolean): number {
  let code = 0;
  for (let at = wordLength(index, id) - 1; at >= stem; at--) code = code * CODES + letterAt(index, id, at, atEnd) + 1;
  return code;
}

function edgeText(code: number, letter: string[], atEnd: boolean): string {
  let text = '';
  for (let rest = code; rest > 0; rest = Math.floor(rest / CODES)) {
    const next = letter[(rest % CODES) - 1]!;
    text = atEnd ? text + next : next + text;
  }
  return text;
}

/** Length in code units of the outermost `count` letters. */
function unitsOf(index: PatternIndex, id: number, count: number, atEnd: boolean): number {
  const key = index.keys[id]!;
  if (key.length === wordLength(index, id)) return count;
  const word = letters(key);
  return (atEnd ? word.slice(-count) : word.slice(0, count)).join('').length;
}

/**
 * Words of one or two letters turn up inside others all the time, so they are no evidence. Where a sign is a
 * whole syllable, though, words are short and two signs are a respectable stem.
 */
function shortestStem({ codes, keys }: PatternIndex): number {
  return codes.length / Math.max(1, keys.length) < 5.5 ? 2 : 3;
}

/**
 * Example pairs for the user to judge by. The learner puts them in order. Examples are the best known words
 * among the better half; the last few are shown as doubtful, being accidents like on/onion more often than not.
 */
function withExamples(
  finding: Finding,
  lexicon: Lexicon,
  casing: Casing,
  refused: Uint8Array | null,
): EndingSuggestion {
  const op = toOp(finding);
  const { rows, forms, scores } = learn([op], lexicon, casing, new Map(), refused);
  const pairs = Array.from(rows, (id, row) => {
    const base = lexicon.entries[id]!;
    const form = lexicon.entries[forms[row]!]!;
    return { base: base.word, form: form.word, score: scores[row]!, count: Math.min(base.count, form.count) };
  });
  type Pair = (typeof pairs)[number];
  const show = ({ base, form }: Pair) => ({ base, form });
  pairs.sort((a, b) => b.score - a.score || b.count - a.count || compareWords(a.base, b.base));
  const better = pairs.slice(0, Math.max(EXAMPLES, Math.ceil(pairs.length / 2)));
  const rest = pairs.slice(better.length);
  return {
    op,
    pairs: pairs.length,
    examples: better.sort((a, b) => b.count - a.count || compareWords(a.base, b.base)).slice(0, EXAMPLES).map(show),
    doubtful: rest.filter((pair) => pair.score < DOUBT).slice(-DOUBTFUL).map(show),
    score: finding.score,
  };
}
