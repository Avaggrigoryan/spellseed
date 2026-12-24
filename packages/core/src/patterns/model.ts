import type { FormOp, Lexicon, WordEntry } from '../types.ts';
import { lowerCase, type Casing } from '../util.ts';
import { Cues, clampLog, type Cue, type Edge, type Rivals } from './cues.ts';
import { letters } from './letters.ts';
import { applyOp } from './ops.ts';
import { prepareIndex, MAX_ADDED, MAX_LENGTH, type PatternIndex } from './word-index.ts';

/**
 * How the program guesses which words take the same forms as an example.
 *
 * For every word that has at least one of the forms in the text, two things are estimated together:
 *
 * - does each op FIT the word? Judged by comparing how often the op was seen next to the same letters, after the
 *   same earlier ending, next to the same rival forms, or in words with a capital, with how often it should have
 *   been seen there, given how frequent those words are; and by how words with this ending usually sound before
 *   it. An op that never turns up after a certain vowel, although it had many chances, does not fit there. This is
 *   where vowel harmony comes from: nobody has to state the rule.
 * - does the word BELONG to the pattern at all? Every form seen speaks for it, more so when a pair like that
 *   rarely happens by accident; every form missing speaks against it, more so when the word is frequent.
 *
 * Each needs the other, so both are worked out in a few rounds. The score is the chance that all forms are right,
 * and one bad form is enough to spoil it.
 *
 * The numbers below were set on Turkish, Hungarian, Basque and Spanish text (9,000 to 320,000 words, and
 * frequency lists) with Hunspell dictionaries as judge. Halving or doubling most of them moves the precision of
 * the first 50 candidates by less than half a point. Three matter more: BELONGS_AT_FIRST (up to 3.4 points),
 * FITS_AT_FIRST (1.8, and it decides whether a score can be read as a chance) and BELONGING_BONUS (1.6).
 */

/** Log-odds that a word belongs, and that an op fits, before anything is known. */
const BELONGS_AT_FIRST = -3.5;
const FITS_AT_FIRST = 2.2;
/** An op that is hardly ever used is more often wrong than merely rare. Weight on the log of its rate. */
const RATE_WEIGHT = 0.5;
const USUAL_RATE = 0.1;
const LETTERS_WEIGHT = 1.2;
/** What it says against a form that it is missing although the word is frequent. */
const MISSING_WEIGHT = 1.2;
/** How much one answer of the user says about similar words, for each cue they share. */
const ANSWER_WEIGHT = 0.6;
/** "Yes" confirms what the text already suggested; "no" is news. */
const YES_WEIGHT = 0.25;
/** Words come in bursts, so a form can be missing more often than plain chance would allow. */
const BURSTINESS = 0.5;
/** Belonging matters less for the score than right forms do. */
const BELONGING_BONUS = 3;
/** Between accident rates of 1 in 100,000 and 1 in 2. */
const LEAST_ACCIDENT = 1e-5;
const MOST_ACCIDENT = 0.5;
const ROUNDS = 3;

/** Cells of `Model.forms` that hold no entry id. */
const UNSEEN = -1;
const NOT_APPLICABLE = -2;

/** What the user said about a word: right altogether, right except for some ops, or not a word like this. */
export interface Answer {
  right: boolean;
  except: readonly number[];
}

export interface Model {
  /** Entry ids of the words with at least one form in the text, and of the answered ones. */
  rows: Uint32Array;
  /** Row by row, one cell per op: the entry id of the form, UNSEEN or NOT_APPLICABLE. */
  forms: Int32Array;
  /** One per row: the chance that the word belongs and all its forms are right. */
  scores: Float64Array;
}

interface PreparedOp {
  op: FormOp;
  edges: { edge: Edge; letters: [Cue, Cue, Cue]; vowel: Cue; tail: Cue }[];
  /** Names seldom take a plural; where all nouns have a capital, verb endings avoid them. */
  capital: Cue;
  rivals: Rivals | null;
  sound: Float64Array;
}

export function learn(
  rawOps: readonly FormOp[],
  lexicon: Lexicon,
  casing: Casing,
  answers: ReadonlyMap<number, Answer>,
  refused: Uint8Array | null,
): Model {
  const index = prepareIndex(lexicon);
  const width = rawOps.length;
  const ops = rawOps.map((op) => lowerCaseOp(op, casing));
  const pairs = ops.map((op, i) => findPairs(op, rawOps[i]!, lexicon, index, refused));

  const ids: number[] = [];
  for (let id = 0; id < index.keys.length; id++) {
    if (answers.has(id) || pairs.some(({ formOf }) => formOf[id]! >= 0)) ids.push(id);
  }
  const rows = Uint32Array.from(ids);
  const forms = new Int32Array(rows.length * width);
  const accident = new Float64Array(rows.length * width);
  rows.forEach((id, row) => {
    for (let i = 0; i < width; i++) {
      const form = pairs[i]!.formOf[id]!;
      const cell = row * width + i;
      if (form >= 0) forms[cell] = form;
      else forms[cell] = applyOp(lexicon.entries[id]!.word, rawOps[i]!) === null ? NOT_APPLICABLE : UNSEEN;
    }
  });

  const cues = new Cues(index, lexicon, rows, refused);
  const prepared = ops.map((op, i): PreparedOp => {
    const edges = edgesOf(op, index);
    const sound = new Float64Array(rows.length);
    for (const edge of edges) cues.sound(edge).forEach((value, row) => (sound[row]! += value));
    const likely = accidentRate(edges, pairs[i]!.alike / Math.max(1, index.keys.length), index);
    rows.forEach((id, row) => (accident[row * width + i] = likely(index.offsets[id + 1]! - index.offsets[id]!)));
    return {
      op,
      edges: edges.map((edge) => ({ edge, ...cues.context(edge), tail: cues.tail(edge.atEnd) })),
      // An op that changes both ends has no single ending that could have a rival.
      rivals: edges.length === 1 ? cues.rivals(edges[0]!) : null,
      capital: cues.capital,
      sound,
    };
  });

  const learner = new Learner(prepared, forms, accident, rows, lexicon.entries, answers);
  for (let round = 0; round < ROUNDS; round++) learner.round();
  return { rows, forms, scores: learner.scores() };
}

class Learner {
  readonly #ops: PreparedOp[];
  readonly #width: number;
  readonly #size: number;
  readonly #forms: Int32Array;
  readonly #accident: Float64Array;
  readonly #answers: (Answer | undefined)[];
  /** Words of similar frequency share a class, in quarters of a doubling. */
  readonly #frequency: Int32Array;
  /** Per cell: log-odds that the op fits; chance that a right form would have been seen; weight for belonging. */
  readonly #fits: Float64Array;
  readonly #visible: Float64Array;
  readonly #evidence: Float64Array;
  /** Per row: log-odds that the word belongs. */
  readonly #belongs: Float64Array;
  /** Per row, for the op at hand: how often it was seen and how often it should have been. */
  readonly #seen: Float64Array;
  readonly #expected: Float64Array;

  constructor(
    ops: PreparedOp[],
    forms: Int32Array,
    accident: Float64Array,
    rows: Uint32Array,
    entries: WordEntry[],
    answers: ReadonlyMap<number, Answer>,
  ) {
    this.#ops = ops;
    this.#width = ops.length;
    this.#size = rows.length;
    this.#forms = forms;
    this.#accident = accident;
    this.#answers = Array.from(rows, (id) => answers.get(id));
    this.#frequency = Int32Array.from(rows, (id) => frequencyClass(entries[id]!.count));
    this.#fits = new Float64Array(forms.length);
    this.#visible = new Float64Array(forms.length);
    this.#evidence = new Float64Array(forms.length);
    this.#belongs = new Float64Array(rows.length);
    this.#seen = new Float64Array(rows.length);
    this.#expected = new Float64Array(rows.length);
    ops.forEach((op, i) => {
      this.#setRate(i, USUAL_RATE);
      for (let row = 0; row < this.#size; row++) this.#fits[row * this.#width + i] = FITS_AT_FIRST + op.sound[row]!;
    });
    this.#weighBelonging();
  }

  round(): void {
    this.#ops.forEach((op, i) => {
      const rate = this.#countOccurrences(i);
      const fits = op.sound.map((sound) => FITS_AT_FIRST + RATE_WEIGHT * Math.log(rate / USUAL_RATE) + sound);
      for (const { letters: near, tail } of op.edges) {
        this.#addLetters(near, fits);
        this.#addCue(tail, fits);
      }
      this.#addCue(op.capital, fits);
      if (op.rivals) this.#addRivals(op.rivals, fits);
      this.#addAnswers(op, i, fits);
      for (let row = 0; row < this.#size; row++) this.#fits[row * this.#width + i] = fits[row]!;
    });
    this.#weighBelonging();
  }

  scores(): Float64Array {
    const scores = new Float64Array(this.#size);
    for (let row = 0; row < this.#size; row++) {
      let score = chance(this.#belongs[row]! + BELONGING_BONUS);
      for (let i = 0; i < this.#width; i++) {
        const cell = row * this.#width + i;
        if (this.#forms[cell] !== UNSEEN) continue;
        score *= chance(this.#fits[cell]! + MISSING_WEIGHT * Math.log(1 - this.#visible[cell]!));
      }
      scores[row] = roundScore(score);
    }
    return scores;
  }

  /** Bayes: each form, seen or missing, moves the odds that the word belongs to the pattern. */
  #weighBelonging(): void {
    for (let row = 0; row < this.#size; row++) {
      let sum = BELONGS_AT_FIRST;
      for (let i = 0; i < this.#width; i++) {
        const cell = row * this.#width + i;
        const likely = chance(this.#fits[cell]!) * this.#visible[cell]!;
        const form = this.#forms[cell]!;
        let evidence = 0;
        if (form >= 0) evidence = Math.max(-1, Math.log(likely / this.#accident[cell]!));
        else if (form === UNSEEN) evidence = Math.log(1 - likely);
        this.#evidence[cell] = evidence;
        sum += evidence;
      }
      this.#belongs[row] = sum;
    }
  }

  /**
   * Fills `#seen` and `#expected` for one op and returns how often the op's form occurs per occurrence of the word.
   * Words count as far as their OTHER forms say that they belong; otherwise the op would vouch for itself.
   * Refused words count for nothing, and a form the user marked wrong counts fully as missing. Confirmed words
   * count as before: the user mostly sees the best rows, so giving those more weight would make the op look
   * more regular with every "yes".
   */
  #countOccurrences(i: number): number {
    const classes = new Float64Array(FREQUENCY_CLASSES);
    let seen = 0;
    for (let row = 0; row < this.#size; row++) {
      const cell = row * this.#width + i;
      const answer = this.#answers[row];
      let weight = 0;
      if (this.#forms[cell] !== NOT_APPLICABLE) {
        weight = chance(this.#belongs[row]! - this.#evidence[cell]!);
        if (answer && !answer.right) weight = 0;
        else if (answer?.except.includes(i)) weight = 1;
      }
      this.#seen[row] = this.#forms[cell]! >= 0 ? weight : 0;
      this.#expected[row] = weight;
      seen += this.#seen[row]!;
      classes[this.#frequency[row]!]! += weight;
    }
    const rate = rateThatExplains(seen, classes);
    this.#setRate(i, rate);
    for (let row = 0; row < this.#size; row++) {
      this.#expected[row]! *= this.#visible[row * this.#width + i]!;
    }
    return rate;
  }

  #setRate(i: number, rate: number): void {
    const visible = Float64Array.from({ length: FREQUENCY_CLASSES }, (_, c) => visibility(rate, c));
    for (let row = 0; row < this.#size; row++) this.#visible[row * this.#width + i] = visible[this.#frequency[row]!]!;
  }

  /** From one letter to three: each step starts from what the shorter context says, so rare contexts stay modest. */
  #addLetters(near: readonly Cue[], fits: Float64Array): void {
    const ratio = new Float64Array(this.#size).fill(1);
    for (const cue of near) {
      const { seen, expected } = this.#tally(cue);
      for (let row = 0; row < this.#size; row++) {
        const value = cue.values[row]!;
        // A word never testifies in its own case.
        ratio[row] =
          (seen[value]! - this.#seen[row]! + ratio[row]!) / (expected[value]! - this.#expected[row]! + 1);
      }
    }
    for (let row = 0; row < this.#size; row++) fits[row]! += LETTERS_WEIGHT * clampLog(ratio[row]!);
  }

  #addCue(cue: Cue, fits: Float64Array): void {
    const { seen, expected } = this.#tally(cue);
    for (let row = 0; row < this.#size; row++) {
      const value = cue.values[row]!;
      if (value < 0) continue;
      const ratio = (seen[value]! - this.#seen[row]! + 1) / (expected[value]! - this.#expected[row]! + 1);
      fits[row]! += clampLog(ratio);
    }
  }

  /** Only the strongest objection counts, however many rivals a word has. */
  #addRivals(rivals: Rivals, fits: Float64Array): void {
    const seen = new Float64Array(rivals.size);
    const expected = new Float64Array(rivals.size);
    rivals.rows.forEach((row, n) => {
      seen[rivals.values[n]!]! += this.#seen[row]!;
      expected[rivals.values[n]!]! += this.#expected[row]!;
    });
    const objection = new Float64Array(this.#size);
    rivals.rows.forEach((row, n) => {
      const value = rivals.values[n]!;
      const ratio = (seen[value]! - this.#seen[row]! + 1) / (expected[value]! - this.#expected[row]! + 1);
      objection[row] = Math.min(objection[row]!, clampLog(ratio));
    });
    for (let row = 0; row < this.#size; row++) fits[row]! += objection[row]!;
  }

  /** Words that end like a confirmed one gain, words that end like a refused one lose. */
  #addAnswers(op: PreparedOp, i: number, fits: Float64Array): void {
    const verdicts = this.#answers.map((answer, row) => (answer ? this.#verdict(answer, row, i) : 0));
    if (verdicts.every((verdict) => verdict === 0)) return;
    const cues = op.edges.flatMap(({ letters: near, vowel, tail }) => [...near, vowel, tail]);
    for (const cue of [...cues, op.capital]) {
      const yes = new Float64Array(cue.size).fill(0.5);
      const no = new Float64Array(cue.size).fill(0.5);
      verdicts.forEach((verdict, row) => {
        const value = cue.values[row]!;
        if (value < 0) return;
        if (verdict > 0) yes[value]! += verdict;
        else no[value]! -= verdict;
      });
      for (let row = 0; row < this.#size; row++) {
        const value = cue.values[row]!;
        if (value < 0) continue;
        const own = verdicts[row]!;
        const balance = Math.log((yes[value]! - Math.max(0, own)) / (no[value]! + Math.min(0, own)));
        fits[row]! += ANSWER_WEIGHT * (balance > 0 ? YES_WEIGHT : 1) * balance;
      }
    }
  }

  /** From -1 (this op was wrong) to 1 (it was right). */
  #verdict(answer: Answer, row: number, i: number): number {
    const form = this.#forms[row * this.#width + i]!;
    if (form === NOT_APPLICABLE) return 0;
    if (answer.right) return answer.except.includes(i) ? -1 : 1;
    // A plain "no" does not say which form was wrong, so the unlikely ones share the blame.
    if (form !== UNSEEN) return 0;
    let doubts = 0;
    for (let other = 0; other < this.#width; other++) {
      const cell = row * this.#width + other;
      if (this.#forms[cell] === UNSEEN) doubts += chance(-this.#fits[cell]!);
    }
    return -chance(-this.#fits[row * this.#width + i]!) / doubts;
  }

  #tally(cue: Cue): { seen: Float64Array; expected: Float64Array } {
    const seen = new Float64Array(cue.size);
    const expected = new Float64Array(cue.size);
    for (let row = 0; row < this.#size; row++) {
      const value = cue.values[row]!;
      if (value < 0) continue;
      seen[value]! += this.#seen[row]!;
      expected[value]! += this.#expected[row]!;
    }
    return { seen, expected };
  }
}

/** The last digits of logarithms differ between machines, and the order of the results must not. */
export function roundScore(score: number): number {
  return Math.round(score * 10_000) / 10_000;
}

const chance = (logOdds: number): number => 1 / (1 + Math.exp(-logOdds));

const FREQUENCY_CLASSES = 64;

function frequencyClass(count: number): number {
  return Math.min(FREQUENCY_CLASSES - 1, Math.round(4 * Math.log2(Math.max(1, count))));
}

/** Chance that a right form of a word of this frequency turns up in the text at least once. */
function visibility(rate: number, frequency: number): number {
  const expected = rate * 2 ** (frequency / 4);
  return Math.min(0.98, Math.max(0.01, 1 - (1 + expected / BURSTINESS) ** -BURSTINESS));
}

/** The rate at which words with these frequencies would show `seen` forms. Found by halving the interval. */
function rateThatExplains(seen: number, classes: Float64Array): number {
  let low = 1e-4;
  let high = 20;
  for (let step = 0; step < 18; step++) {
    const middle = Math.sqrt(low * high);
    let expected = 0;
    classes.forEach((words, frequency) => (expected += words * visibility(middle, frequency)));
    if (expected < seen + 0.1) low = middle;
    else high = middle;
  }
  return low;
}

function lowerCaseOp(op: FormOp, casing: Casing): FormOp {
  const low = (text: string): string => lowerCase(text, casing);
  return {
    pre: { strip: low(op.pre.strip), add: low(op.pre.add) },
    suf: { strip: low(op.suf.strip), add: low(op.suf.add) },
  };
}

interface Pairs {
  /** For every entry, the entry id of its form or UNSEEN. */
  formOf: Int32Array;
  /** Number of words that look like forms of this op, whether or not their base is known. */
  alike: number;
}

/** Finds all words whose form under this op is in the text, starting from the form, because few words end like it. */
function findPairs(
  op: FormOp,
  rawOp: FormOp,
  lexicon: Lexicon,
  { keys }: PatternIndex,
  refused: Uint8Array | null,
): Pairs {
  const { pre, suf } = op;
  const formOf = new Int32Array(keys.length).fill(UNSEEN);
  let alike = 0;
  keys.forEach((key, form) => {
    if (key.length <= pre.add.length + suf.add.length || refused?.[form]) return;
    if (!key.endsWith(suf.add) || !key.startsWith(pre.add)) return;
    alike++;
    const stem = key.slice(pre.add.length, key.length - suf.add.length);
    const base = lexicon.byKey.get(pre.strip + stem + suf.strip);
    if (base === undefined || base === form || refused?.[base]) return;
    // The key can fit where the spelling does not: c → g does not apply to the name Caernarfon as written.
    if (applyOp(keys[base]!, op) === key && applyOp(lexicon.entries[base]!.word, rawOp) !== null) formOf[base] = form;
  });
  return { formOf, alike };
}

function edgesOf(op: FormOp, { alphabet }: PatternIndex): Edge[] {
  const edges: Edge[] = [];
  for (const [atEnd, { strip, add }] of [[false, op.pre], [true, op.suf]] as const) {
    if (strip === '' && add === '') continue;
    // A letter the text does not have gets a number no word contains.
    const addCodes = letters(add).map((letter) => alphabet.get(letter) ?? -1);
    edges.push({ atEnd, strip, stripLength: letters(strip).length, add, addCodes });
  }
  return edges;
}

/** Chance that a word of a given length has such a "form" without being related to it. */
function accidentRate(edges: Edge[], share: number, { growth }: PatternIndex): (length: number) => number {
  return (length) => {
    let ways = 1;
    for (const { atEnd, stripLength, addCodes } of edges) {
      const stem = Math.min(MAX_LENGTH, Math.max(1, length - stripLength));
      const added = Math.min(MAX_ADDED, Math.max(1, addCodes.length));
      ways = Math.min(ways, growth[atEnd ? 'end' : 'start'][stem]![added]!);
    }
    return Math.min(MOST_ACCIDENT, Math.max(LEAST_ACCIDENT, (ways + 0.05) * share));
  };
}
