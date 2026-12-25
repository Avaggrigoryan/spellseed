/** The questions, one function each. What they mean and why they are asked this way is in bench/README.md. */
import { createEngine } from '@spellseed/engine';
import {
  defaultLanguage, formsOf, measure, normalizeText, tokenize, wordKey, type AuditReport, type LanguageSettings, type ReportCard,
} from '@spellseed/core';
import { mean, passagesOf, rangeOf, round, sampleOf, type CountedSentence, type Range } from './chance.ts';
import { fetchPinned } from './download.ts';
import { EVERYTHING, putIn, tryOut, writeDictionary, type Dictionary, type Ground, type Work } from './grow.ts';
import { openJudge, type Judgement, type OpenJudge } from './judge.ts';
import type { BenchLanguage, ReferenceLanguage } from './languages.ts';
import { plantMistakes } from './mistakes.ts';
import { review } from './reviewer.ts';
import { taught, teach, type TaughtWord } from './teacher.ts';
import { readTreebank, type Sentence, type TreebankText } from './treebank.ts';

export type Part = 'dev' | 'test';

/** How a dictionary does on text it has not seen. Shares are 0..1. */
export interface Outcome {
  /** Share of the running words it accepts. */
  known: number;
  /** Share of made-up one-letter mistakes it notices. */
  caught: number;
}

export interface OutcomeWithRange extends Outcome {
  range: Range;
}

/** By how much the known share is higher than with another dictionary on the same text. Can be negative. */
export type Gain = Range & { value: number };

export interface Planted {
  /** Wrong spellings in the text, different ones, and how many of them got into the dictionary. */
  slips: { planted: number; accepted: number };
  habits: { planted: number; accepted: number };
}

export interface CardCheck {
  how: 'one text' | 'separate texts';
  heldOut: ReportCard['heldOut'];
  answers: number;
  estimate: Range & { value: number };
  caught: number;
  grade: ReportCard['grade'];
}

export interface LessonResult extends OutcomeWithRange {
  /** At most so many forms were taught with each word. */
  forms: number;
  words: number;
  /** Rows looked at, and single forms crossed out in them. Together they are the answers it took. */
  rows: number;
  crossedOut: number;
  /** Words accepted together at the end. */
  bulk: number;
  /** Words the dictionary gained that the text does not have, and how many of them the judge does not accept. */
  newForms: number;
  doubtful: number;
  /** What the lesson added, and how that compares with the same number of answers about single words. */
  gain: Gain;
  gainInstead: Gain;
  ahead: Gain;
}

/** Words of the training text by how often they occur, without those the program finds odd. */
export interface SeenRow {
  /** 1, 2, 3, or 4 for "4 times and more". */
  times: number;
  words: number;
  /** How many of them the judge accepts; null without a judge. */
  accepted: number | null;
  /** How many of them the linguists marked as mistakes, every time they occur. */
  marked: number;
}

export interface DefaultsRow {
  /** Planted mistakes per 100 words. */
  per100: number;
  minCount: number;
  maxSuspicion: number;
  accepted: number;
  mistakes: number;
  known: number;
}

export interface LanguageResult {
  tag: string;
  name: string;
  text: {
    trainWords: number;
    trainDistinct: number;
    documents: number;
    unseenWords: number;
    /** Share of the unseen sentences that the training text happens to have too, word for word. */
    repeated: number;
  };
  amounts: { words: number; automatic: Range & { value: number }; everything: Range & { value: number } }[];
  automatic: OutcomeWithRange & { words: number };
  everything: OutcomeWithRange & { words: number };
  planted: { automatic: Planted; everything: Planted };
  /** Mistakes the writers really made, as far as the linguists marked them. */
  marked: { words: number; automatic: number; everything: number } | null;
  review: (OutcomeWithRange & { answers: number; yes: number; gain: Gain })[] | null;
  endings: { before: OutcomeWithRange; lessons: LessonResult[] } | null;
  cards: CardCheck[];
  forecast: { words: number; estimate: number; forecast: number; estimateLater: number } | null;
  audit: AuditResult | null;
  seen: SeenRow[];
  defaults: DefaultsRow[];
  /** Words checked both with our checker and with real Hunspell, and how often they disagreed. */
  agreement: { checked: number; different: number };
}

export interface AuditResult extends OutcomeWithRange {
  words: number;
  grade: AuditReport['grade'];
  /** What the dictionary knows as it is handed out, when a wrong number in it had to be corrected first. */
  asShipped: number | null;
}

const AMOUNTS = [1000, 3000, 10_000, 30_000, 100_000, 300_000];
const SEEDS = [1, 2, 3, 4, 5];
const ANSWERS = [0, 100, 500, 2000];
/** What the reviewer had done before teaching endings, and before the second check of the report card. */
const USUAL_ANSWERS = 500;
const PLANTED_RATE = 0.01;
const RATES = [1, 3];
const MIN_COUNTS = [2, 3, 4, 5];
const MAX_SUSPICIONS = [0.1, 0.25, 0.4, 1];
/** Teach at most this many forms with each word: all that are in taught.json, or only the first two. */
const LESSONS = [8, 2];
/** With fewer marked mistakes a share says nothing. */
const ENOUGH_MARKED = 20;

const linesOf = (sentences: readonly Sentence[]): string => sentences.map(({ text }) => text).join('\n');

async function readPart(file: Promise<Uint8Array>): Promise<TreebankText> {
  return readTreebank(new TextDecoder().decode(await file));
}

/** The unseen text, in a form in which many dictionaries can be tried on it. */
class Unseen {
  readonly text: string;
  readonly language: LanguageSettings;
  readonly words: number;
  /** The words of each passage of ten sentences. */
  readonly #passages: string[][] = [];

  constructor(sentences: readonly Sentence[], language: LanguageSettings) {
    this.language = language;
    this.text = linesOf(sentences);
    const asItStands = { dedupeLines: false, fixMixedScripts: false, replacements: [], excludedLines: [] };
    for (let i = 0; i < sentences.length; i += 10) {
      const passage = normalizeText(linesOf(sentences.slice(i, i + 10)), language, asItStands);
      this.#passages.push([...tokenize(passage, language)].map(({ word }) => word));
    }
    this.words = this.#passages.reduce((sum, passage) => sum + passage.length, 0);
  }

  try(check: Judgement): Outcome & { grade: AuditReport['grade'] } {
    const { running, typosCaught, grade } = tryOut(check, this.text, this.language);
    return { known: running.value, caught: typosCaught, grade };
  }

  tryWithRange(check: Judgement): OutcomeWithRange & { grade: AuditReport['grade'] } {
    const counted = this.#passages.map((words) => ({ known: words.filter(check).length, words: words.length }));
    const outcome = this.try(check);
    const known = round(counted.reduce((sum, passage) => sum + passage.known, 0) / this.words);
    // Counted twice, by the program and here, so that a slip in either would show.
    if (known !== outcome.known) throw new Error(`Two ways of counting gave ${known} and ${outcome.known}.`);
    return { ...outcome, range: rangeOf(counted) };
  }

  /** Both dictionaries meet the same passages, so the difference is known much better than either share. */
  gain(check: Judgement, than: Judgement): Gain {
    const counted = this.#passages.map((words) => ({
      known: words.filter(check).length - words.filter(than).length, words: words.length,
    }));
    return { value: round(counted.reduce((sum, passage) => sum + passage.known, 0) / this.words), ...rangeOf(counted) };
  }

  different(): Set<string> {
    return new Set(this.#passages.flat());
  }
}

export async function examine(entry: BenchLanguage, part: Part): Promise<LanguageResult> {
  const { treebank } = entry;
  const language = defaultLanguage(entry.tag);
  const unseenFile = treebank[part];
  if (!unseenFile) throw new Error(`The ${entry.name} treebank has no ${part} part.`);
  const train = await readPart(fetchPinned(treebank, treebank.train));
  const unseenPart = await readPart(fetchPinned(treebank, unseenFile));
  const judge = entry.judge ? await openJudge(entry.judge) : null;

  const sentences: CountedSentence[] = train.sentences.map((sentence) => ({
    ...sentence, words: [...tokenize(sentence.text, language)].length,
  }));
  const passages = passagesOf(sentences);
  const text = linesOf(sentences);
  const ground = putIn([text], language);
  const { lexicon } = ground;
  const unseen = new Unseen(unseenPart.sentences, language);
  const agreement = { checked: 0, different: 0 };

  const automatic = writeDictionary(ground);
  const everything = writeDictionary(ground, EVERYTHING);
  const automaticOutcome = unseen.tryWithRange(automatic.check);
  const everythingOutcome = unseen.tryWithRange(everything.check);
  await compareWithHunspell(automatic, unseen, agreement);
  await compareWithHunspell(everything, unseen, agreement);

  const planted = plantMistakes(text, lexicon, language, PLANTED_RATE, 1);
  const spoilt = putIn([planted.text], language);
  const countPlanted = (dictionary: Dictionary): Planted => ({
    slips: { planted: planted.slips.length, accepted: acceptedOf(planted.slips, dictionary) },
    habits: { planted: planted.habits.length, accepted: acceptedOf(planted.habits, dictionary) },
  });

  let reviewed: LanguageResult['review'] = null;
  let endings: LanguageResult['endings'] = null;
  const cards = checkCards(train, ground, automatic, 0);
  if (judge) {
    reviewed = [];
    for (const answers of ANSWERS) {
      const { decisions, yes, no } = review(ground, judge.accepts, answers);
      const dictionary = writeDictionary(ground, { decisions });
      if (answers === USUAL_ANSWERS) {
        cards.push(...checkCards(train, ground, dictionary, answers));
        await compareWithHunspell(dictionary, unseen, agreement);
        const lesson = taught[entry.tag];
        if (lesson) endings = await teachEndings(ground, unseen, judge.accepts, lesson, { decisions }, agreement);
      }
      reviewed.push({
        ...withoutGrade(unseen.tryWithRange(dictionary.check)), answers: yes + no, yes, gain: unseen.gain(dictionary.check, automatic.check),
      });
      if (yes + no < answers) break;
    }
  }

  const result: LanguageResult = {
    tag: entry.tag,
    name: entry.name,
    text: {
      trainWords: lexicon.totalTokens,
      trainDistinct: lexicon.entries.length,
      documents: train.documents,
      unseenWords: unseen.words,
      repeated: repeatedShare(train.sentences, unseenPart.sentences),
    },
    amounts: byAmount(passages, language, unseen, lexicon.totalTokens, [automaticOutcome.known, everythingOutcome.known]),
    automatic: { ...withoutGrade(automaticOutcome), words: automatic.compiled.stats.accepts },
    everything: { ...withoutGrade(everythingOutcome), words: everything.compiled.stats.accepts },
    planted: { automatic: countPlanted(writeDictionary(spoilt)), everything: countPlanted(writeDictionary(spoilt, EVERYTHING)) },
    marked: countMarked(train, ground, automatic, everything),
    review: reviewed,
    endings,
    cards,
    forecast: checkForecast(passages, language, lexicon.totalTokens, cards[0]!.estimate.value),
    audit: judge ? audit(judge, unseen) : null,
    seen: countSeen(train, ground, judge),
    defaults: treebank.dev ? tryDefaults(ground, text, new Unseen((await readPart(fetchPinned(treebank, treebank.dev))).sentences, language)) : [],
    agreement,
  };
  judge?.close();
  return result;
}

const withoutGrade = ({ known, caught, range }: OutcomeWithRange): OutcomeWithRange => ({ known, caught, range });

/** Question 1: the share of unseen text that is known, for growing amounts of text. */
function byAmount(
  passages: readonly CountedSentence[][], language: LanguageSettings, unseen: Unseen, all: number, [automaticAll, everythingAll]: [number, number],
): LanguageResult['amounts'] {
  const spread = (values: number[]) => ({ value: round(mean(values)), low: Math.min(...values), high: Math.max(...values) });
  // Close to the whole text, five samples would be five times nearly the same text.
  const amounts = AMOUNTS.filter((amount) => amount < all * 0.8).map((words) => {
    const runs = SEEDS.map((seed) => {
      const ground = putIn([linesOf(sampleOf(passages, words, seed))], language);
      return [unseen.try(writeDictionary(ground).check).known, unseen.try(writeDictionary(ground, EVERYTHING).check).known] as const;
    });
    return { words, automatic: spread(runs.map(([share]) => share)), everything: spread(runs.map(([, share]) => share)) };
  });
  return [...amounts, { words: all, automatic: spread([automaticAll]), everything: spread([everythingAll]) }];
}

/** How many of these words, given by their keys, did the dictionary take in, in the spelling of the text? */
function acceptedOf(keys: readonly string[], { lexicon, check }: Dictionary): number {
  return keys.filter((key) => {
    const entry = lexicon.entries[lexicon.byKey.get(key) ?? -1];
    return entry !== undefined && check(entry.word);
  }).length;
}

/** The keys of all words that only ever occur with the linguists' mark "this is a mistake". */
function markedWords(train: TreebankText, { lexicon, project: { language } }: Ground): string[] {
  const marks = new Map<string, number>();
  for (const written of train.misspelled) {
    // Numbers and signs are not words, and a mark on one half of a word says nothing about the whole.
    const [token, ...more] = tokenize(written, language);
    if (!token || more.length > 0 || token.end - token.start !== written.length) continue;
    const key = wordKey(token.word, language.casing);
    marks.set(key, (marks.get(key) ?? 0) + 1);
  }
  return [...marks].filter(([key, count]) => lexicon.entries[lexicon.byKey.get(key) ?? -1]?.count === count).map(([key]) => key);
}

function countMarked(train: TreebankText, ground: Ground, automatic: Dictionary, everything: Dictionary): LanguageResult['marked'] {
  const wrong = markedWords(train, ground);
  if (wrong.length < ENOUGH_MARKED) return null;
  return { words: wrong.length, automatic: acceptedOf(wrong, automatic), everything: acceptedOf(wrong, everything) };
}

/** Question 6: is a word that occurs twice as likely to be right as one that occurs three times? */
function countSeen(train: TreebankText, ground: Ground, judge: OpenJudge | null): SeenRow[] {
  const { lexicon, suspicions, project: { review: { autoMaxSuspicion } } } = ground;
  const marked = new Set(markedWords(train, ground));
  return [1, 2, 3, 4].map((times) => {
    const words = lexicon.entries.filter(({ id, count }) => Math.min(count, 4) === times && suspicions[id]!.score <= autoMaxSuspicion);
    return {
      times,
      words: words.length,
      accepted: judge && words.filter(({ word }) => judge.accepts(word)).length,
      marked: words.filter(({ key }) => marked.has(key)).length,
    };
  });
}

/** Question 3: what do a few taught words add, and what would the same effort have brought with single words? */
async function teachEndings(
  ground: Ground, unseen: Unseen, judge: Judgement, words: readonly TaughtWord[], before: Work, agreement: LanguageResult['agreement'],
): Promise<LanguageResult['endings']> {
  const { casing } = ground.project.language;
  const start = writeDictionary(ground, before);
  const lessons: LessonResult[] = [];
  for (const most of LESSONS) {
    const { patterns, rows, crossedOut, bulk } = teach(ground, words.map(({ word, forms }) => ({ word, forms: forms.slice(0, most) })), judge);
    const after = writeDictionary(ground, { ...before, patterns });
    await compareWithHunspell(after, unseen, agreement);
    const instead = writeDictionary(ground, { decisions: review(ground, judge, rows + crossedOut, before).decisions });
    const made = patterns.flatMap((pattern) =>
      pattern.members
        .filter(({ verdict }) => verdict === 'yes')
        .flatMap(({ word, except }) => formsOf(pattern, word).filter((form, op) => form !== null && !except.includes(op)) as string[]));
    const gained = [...new Set(made)].filter((form) => !ground.lexicon.byKey.has(wordKey(form, casing)));
    lessons.push({
      forms: most,
      words: words.length,
      ...withoutGrade(unseen.tryWithRange(after.check)),
      rows,
      crossedOut,
      bulk,
      newForms: gained.length,
      doubtful: gained.filter((form) => !judge(form)).length,
      gain: unseen.gain(after.check, start.check),
      gainInstead: unseen.gain(instead.check, start.check),
      ahead: unseen.gain(after.check, instead.check),
    });
  }
  return { before: withoutGrade(unseen.tryWithRange(start.check)), lessons };
}

/** Question 4: the report card is made from the training text alone. The truth stands in the other results. */
function checkCards(train: TreebankText, ground: Ground, whole: Dictionary, answers: number): CardCheck[] {
  const check = (how: CardCheck['how'], dictionary: Dictionary): CardCheck => {
    const { project, lexicon, states, compiled } = dictionary;
    const card = measure(project, lexicon, states, { compiled })!;
    return { how, heldOut: card.heldOut, answers, estimate: card.running, caught: card.typosCaught, grade: card.grade };
  };
  const cards = [check('one text', whole)];
  if (train.documents > 1) {
    const documents = Array.from({ length: train.documents }, (): Sentence[] => []);
    for (const sentence of train.sentences) documents[sentence.document]!.push(sentence);
    const separate = putIn(documents.map(linesOf), ground.project.language);
    cards.push(check('separate texts', writeDictionary(separate, { decisions: whole.project.decisions })));
  }
  return cards;
}

/** Question 4 again: does the forecast for twice as much text, made from half of it, come true? */
function checkForecast(passages: readonly CountedSentence[][], language: LanguageSettings, all: number, estimateLater: number): LanguageResult['forecast'] {
  const { project, lexicon, states, compiled } = writeDictionary(putIn([linesOf(sampleOf(passages, all / 2, 1))], language));
  const card = measure(project, lexicon, states, { compiled })!;
  return card.forecastDouble === null
    ? null
    : { words: card.textWords, estimate: card.running.value, forecast: card.forecastDouble, estimateLater };
}

/** Question 6: other settings of the automatic rule, on the dev part, because this is a question about what to choose. */
function tryDefaults(ground: Ground, text: string, dev: Unseen): DefaultsRow[] {
  const { language } = ground.project;
  return RATES.flatMap((per100) => {
    const planted = plantMistakes(text, ground.lexicon, language, per100 / 100, 1);
    const spoilt = putIn([planted.text], language);
    const wrong = [...planted.slips, ...planted.habits];
    return MIN_COUNTS.flatMap((minCount) => MAX_SUSPICIONS.map((maxSuspicion): DefaultsRow => {
      const dictionary = writeDictionary(spoilt, { review: { autoMinCount: minCount, autoMaxSuspicion: maxSuspicion } });
      return {
        per100, minCount, maxSuspicion,
        accepted: dictionary.compiled.stats.accepts,
        mistakes: acceptedOf(wrong, dictionary),
        known: dev.try(dictionary.check).known,
      };
    }));
  });
}

/** Our own checker is quicker to ask, so it does the counting here. This makes sure that real Hunspell would say the same. */
async function compareWithHunspell({ compiled, check }: Dictionary, unseen: Unseen, agreement: LanguageResult['agreement']): Promise<void> {
  const hunspell = await createEngine(compiled.aff, compiled.dic);
  for (const word of unseen.different()) {
    agreement.checked++;
    if (check(word) !== hunspell.check(word)) agreement.different++;
  }
  hunspell.dispose();
}

function repeatedShare(train: readonly Sentence[], unseen: readonly Sentence[]): number {
  const seen = new Set(train.map(({ text }) => text));
  return round(unseen.filter(({ text }) => seen.has(text)).length / unseen.length);
}

/** Question 5: how does the existing dictionary do on the same text? */
function audit(judge: OpenJudge, unseen: Unseen): AuditResult {
  const { grade, ...outcome } = unseen.tryWithRange(judge.accepts);
  return { ...outcome, words: unseen.words, grade, asShipped: judge.asShipped && unseen.try(judge.asShipped).known };
}

export interface ReferenceResult {
  tag: string;
  name: string;
  audit: AuditResult;
  /** Only where a training part was fetched as well. */
  marked: LanguageResult['marked'];
  seen: SeenRow[];
}

/** Widely used languages: how do well-kept dictionaries do on such text? And, in English, what becomes of real mistakes? */
export async function examineReference({ tag, name, treebank, judge: pinned }: ReferenceLanguage): Promise<ReferenceResult> {
  const language = defaultLanguage(tag);
  const test = await readPart(fetchPinned(treebank, treebank.test));
  const judge = await openJudge(pinned);
  const result: ReferenceResult = { tag, name, audit: audit(judge, new Unseen(test.sentences, language)), marked: null, seen: [] };
  if (treebank.train) {
    const train = await readPart(fetchPinned(treebank, treebank.train));
    const ground = putIn([linesOf(train.sentences)], language);
    result.marked = countMarked(train, ground, writeDictionary(ground), writeDictionary(ground, EVERYTHING));
    result.seen = countSeen(train, ground, judge);
  }
  judge.close();
  return result;
}
