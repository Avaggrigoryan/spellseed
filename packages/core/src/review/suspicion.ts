import type { LanguageSettings, Lexicon, Suspicion, SuspicionReason } from '../types.ts';
import { NO_SCRIPT, scriptOf } from '../text/scripts.ts';
import { compareWords } from '../util.ts';
import { codeWords, decode } from './letters.ts';
import { indexNeighbours } from './neighbours.ts';
import { trainLetters, type LetterModel } from './trigrams.ts';

/*
 * How the score comes about. Every signal gives points, points add up, and seeing a word again and
 * again takes points away. One point is one step in log-odds, so the total turns into something close
 * to "the share of words like this one that are mistakes".
 *
 * The weights come from a logistic regression on Turkish newspaper text (UD Turkish-IMST) with one in
 * a hundred words misspelled at random. Fitted on Turkish alone they rank Basque, Armenian and Welsh
 * text nearly as well as weights fitted on all of them, so they are not tuned to one kind of grammar.
 */
const POINTS = {
  once: 1,
  /** Per doubling of the count. The regression asks for more, but only because random misspellings
   *  never repeat; people do repeat theirs. */
  seenAgain: -1,
  oneSource: 0.3,
  /** Per standard deviation above what is usual for the language. */
  oddLetters: 0.55,
  /** A more frequent word one edit away: a base, plus so much per doubling of the difference. */
  near: 0.5,
  nearPerDoubling: 0.56,
  /** Endings live at the end of the word, so a difference there says less. */
  nearPerDoublingAtEnd: 0.3,
  /** Per bit by which the neighbour's letters are the more likely ones. */
  nearLetters: 0.14,
  /** Short words have neighbours by pure chance. */
  nearShort: -1.7,
  tripled: 3,
  mixedScript: 6,
} as const;

/**
 * Points that give a score of about a half. In text with one mistake per hundred words, 41 % of the
 * words from there up were mistakes, and 76 % of those scoring 0.9 or more. Cleaner text has fewer.
 */
const EVEN = 4;
/** A neighbour has to be at least this much more frequent to say anything. At 20 times it says a lot. */
const MIN_RATIO = 2;
/** Differences this close to the end of the word count as "at the end". */
const ENDING_LENGTH = 3;
const SHORT_WORD = 3;
/** With fewer different words than this, letter statistics are taken with a grain of salt. */
const ENOUGH_WORDS = 500;
/** Reasons are only spelled out when they weigh something. */
const WORTH_SAYING = 1.2;

/**
 * One entry per lexicon entry, by id. Uses the whole text; nothing here is random or
 * depends on the order of the entries, except that ties between equally good neighbours go to the
 * one that sorts first.
 */
export function suspicion(lexicon: Lexicon, language: LanguageSettings): Suspicion[] {
  const { entries } = lexicon;
  if (entries.length === 0) return [];
  const { coded, letters: alphabet } = codeWords(entries.map((e) => e.key));
  const model = trainLetters(coded, entries.map((e) => Math.log2(1 + e.count)), alphabet.length);
  const odd = oddLetters(coded, model);
  const trust = Math.min(1, entries.length / ENOUGH_WORDS);
  const near = nearCommon(lexicon, coded, odd.total, trust);
  const mixed = mixedScripts(coded, alphabet, lexicon);
  const tripled = tripledLetters(coded, alphabet, lexicon);

  return entries.map((entry, id) => {
    const reasons: SuspicionReason[] = [];
    let points = 0;

    if (mixed[id]) {
      points += POINTS.mixedScript;
      reasons.push({ kind: 'mixed-script' });
    }
    const letters = tripled[id];
    if (letters) {
      points += POINTS.tripled;
      reasons.push({ kind: 'repeated-letter', letters });
    }
    if (near.points[id]! > 0) {
      points += near.points[id]!;
      if (near.points[id]! >= WORTH_SAYING) {
        const other = entries[near.best[id]!]!;
        reasons.push({ kind: 'near-common', word: other.word, count: other.count });
      }
    }
    const oddPoints = trust * POINTS.oddLetters * Math.max(0, odd.deviation[id]!);
    points += oddPoints;
    if (oddPoints >= WORTH_SAYING) {
      const [start, end] = model.oddPiece(id, odd.peak[id]!);
      reasons.push({ kind: 'odd-letters', letters: decode(coded[id]!, alphabet, start, end) });
    }
    points += POINTS.once + POINTS.seenAgain * Math.log2(entry.count);
    if (entry.count === 1) reasons.push({ kind: 'seen-once' });
    else if (inOneSourceAgainstTheOdds(lexicon, id)) {
      points += POINTS.oneSource;
      reasons.push({ kind: 'one-source' });
    }
    // Not a fault, so no points; but it is what the user wants to know when asked about the word.
    if (entry.word !== entry.key && entry.lower === 0 && entry.titleMid > 0) reasons.push({ kind: 'maybe-name' });

    return { score: toScore(points), reasons };
  });
}

/** Points to a share between 0 (nothing odd) and 1 (surely a mistake). */
function toScore(points: number): number {
  const share = (p: number): number => 1 / (1 + Math.exp(EVEN - p));
  const nothing = share(0);
  const score = (share(Math.max(0, points)) - nothing) / (1 - nothing);
  // Engines may differ in the last digits of exp and log2; projects must not.
  return Math.round(score * 1e4) / 1e4;
}

interface OddLetters {
  /** Surprise of the whole word in bits. */
  total: Float64Array;
  /** How far the oddest spot of the word is above the usual oddest spot, in standard deviations. */
  deviation: Float64Array;
  /** Where that spot is. */
  peak: Uint32Array;
}

function oddLetters(coded: readonly string[], model: LetterModel): OddLetters {
  const n = coded.length;
  const total = new Float64Array(n);
  const worst = new Float64Array(n);
  const peak = new Uint32Array(n);
  for (let id = 0; id < n; id++) {
    const bits = model.surprises(id);
    // A wrong letter makes itself and the next one unlikely, so two in a row tell more than one.
    let best = -1;
    for (let i = 0; i < bits.length; i++) {
      const here = bits[i]!;
      total[id]! += here;
      const after = bits[i + 1] ?? here;
      if ((here + after) / 2 > best) {
        best = (here + after) / 2;
        peak[id] = after > here ? i + 1 : i;
      }
    }
    worst[id] = best;
  }
  // Median and upper spread instead of mean and deviation, so that a batch of foreign or garbled
  // words cannot move the yardstick it is measured with.
  const sorted = worst.slice().sort();
  const middle = sorted[Math.floor((n - 1) * 0.5)]!;
  const spread = Math.max(0.5, sorted[Math.floor((n - 1) * 0.84)]! - middle);
  return { total, deviation: worst.map((x) => (x - middle) / spread), peak };
}

/** For every word the neighbour that speaks most strongly against it, and for how many points. */
function nearCommon(lexicon: Lexicon, coded: readonly string[], surprise: Float64Array, trust: number): { points: Float64Array; best: Int32Array } {
  const { entries } = lexicon;
  const points = new Float64Array(entries.length);
  const best = new Int32Array(entries.length).fill(-1);
  const counts = Uint32Array.from(entries, (e) => e.count);
  const index = indexNeighbours(coded, counts, entries.filter((e) => e.count >= MIN_RATIO).map((e) => e.id));
  for (const { id, count } of entries) {
    const word = coded[id]!;
    const base = POINTS.near + (word.length <= SHORT_WORD ? POINTS.nearShort : 0);
    index.each(word, count * MIN_RATIO, (other, { at }) => {
      const atEnd = Math.max(word.length, coded[other]!.length) - at <= ENDING_LENGTH;
      const weight =
        base +
        (atEnd ? POINTS.nearPerDoublingAtEnd : POINTS.nearPerDoubling) * Math.log2(counts[other]! / count) +
        trust * POINTS.nearLetters * (surprise[id]! - surprise[other]!);
      const before = best[id]!;
      if (weight > points[id]! || (weight === points[id]! && before >= 0 && compareWords(entries[other]!.key, entries[before]!.key) < 0)) {
        points[id] = weight;
        best[id] = other;
      }
    });
  }
  return { points, best };
}

/** 1 for words that mix scripts, unless the language is simply written that way (θ among Latin letters). */
function mixedScripts(coded: readonly string[], alphabet: readonly string[], lexicon: Lexicon): Uint8Array {
  // Mixing Chinese characters, kana and Hangul is ordinary writing.
  const eastAsian = new Set(['Hani', 'Hira', 'Kana', 'Hang', 'Bopo']);
  const scripts = alphabet.map((char) => {
    const script = scriptOf(char);
    return eastAsian.has(script) ? 'Hani' : script;
  });
  const words = new Map<string, number>();
  const scriptsOf = (word: string): string[] =>
    Array.from(word, (unit) => scripts[unit.charCodeAt(0)] ?? NO_SCRIPT).filter((script) => script !== NO_SCRIPT);
  const found = coded.map(scriptsOf);
  for (const { id, count } of lexicon.entries) {
    for (const script of new Set(found[id])) words.set(script, (words.get(script) ?? 0) + count);
  }

  /** Codes of the letters that are not in the word's main script; on a tie the more widely used script is the main one. */
  const strangers = (word: string, id: number): number[] => {
    const own = found[id]!;
    if (own.every((script) => script === own[0])) return [];
    const letters = new Map<string, number>();
    for (const script of own) letters.set(script, (letters.get(script) ?? 0) + 1);
    const [main] = [...letters.keys()].sort(
      (a, b) => letters.get(b)! - letters.get(a)! || words.get(b)! - words.get(a)! || compareWords(a, b),
    );
    return Array.from(word, (unit) => unit.charCodeAt(0)).filter((code) => scripts[code] !== NO_SCRIPT && scripts[code] !== main);
  };

  const strange = coded.map(strangers);
  const users = new Map<number, number>();
  for (const codes of strange) for (const code of new Set(codes)) users.set(code, (users.get(code) ?? 0) + 1);
  const ordinary = Math.max(10, coded.length * 0.02);
  return Uint8Array.from(strange, (codes) => (codes.some((code) => users.get(code)! < ordinary) ? 1 : 0));
}

/** The tripled letters of each word ("ooo"), or "". Languages that do this normally (Estonian "jäääär") are left alone. */
function tripledLetters(coded: readonly string[], alphabet: readonly string[], lexicon: Lexicon): string[] {
  const found = coded.map((word) => {
    for (let i = 2; i < word.length; i++) {
      if (word[i] === word[i - 1] && word[i] === word[i - 2] && /^\p{L}/u.test(alphabet[word.charCodeAt(i)]!)) {
        let end = i + 1;
        while (word[end] === word[i]) end++;
        return decode(word, alphabet, i - 2, end);
      }
    }
    return '';
  });
  const established = lexicon.entries.filter((e) => found[e.id] && e.count >= 3).length;
  return established >= 3 ? coded.map(() => '') : found;
}

/** Would a word this frequent normally have turned up in another source too? */
function inOneSourceAgainstTheOdds(lexicon: Lexicon, id: number): boolean {
  const { sources, count } = lexicon.entries[id]!;
  if (sources.length !== 1 || lexicon.sources.length < 2) return false;
  const share = lexicon.sources[sources[0]!]!.tokens / lexicon.totalTokens;
  return Math.pow(share, count) < 0.05;
}
