import { createChecker } from '@spellseed/checker';
import { compileDictionary } from '../hunspell/index.ts';
import type { CompiledDictionary, Lexicon, Project, ReportCard, WordState } from '../types.ts';
import { seededRandom } from '../util.ts';
import { planFolds, type Passage } from './folds.ts';
import { forecastDouble, type CurvePoint } from './forecast.ts';
import { gradeOf } from './grade.ts';
import { falseAlarms, mean, share, spread } from './numbers.ts';
import { chancesFrom, coverageOf, indexRecognition } from './recognition.ts';
import { typosCaught } from './typos.ts';

export interface MeasureOptions {
  /** The dictionary written from the same project, lexicon and states. Compiled here when not given. */
  compiled?: CompiledDictionary;
  /** For made-up mistakes and for the order in which text is added to the curve. */
  seed?: number;
}

interface Step {
  /** Running words of training text. */
  words: number;
  running: number;
  distinct: number;
}

const CURVE = [1 / 8, 1 / 4, 1 / 2, 3 / 4, 1];
/** With less than this the first point of the curve rests on a handful of words and a forecast would be guesswork. */
const FORECAST_PASSAGES = 10;
const FORECAST_WORDS = 5000;

/**
 * How well will the dictionary do on text it has not seen? Null when there is no running text.
 *
 * Part of the text is held out in turn, and a word counts as known only if the rest of the text
 * would have led to it. Simulations with known vocabularies (measure.simulation.test.ts) put the
 * result one to four points below the truth. What still leaks in from the held-out part, and flatters:
 *  - Held-out passages share topic and names with their neighbours. In collections of many short
 *    texts that is worth about two points; when the project is two or three books and the new text
 *    is about something else, it can be ten and more. Held-out sources do not have this problem.
 *  - Patterns were taught, and their members confirmed, with all of the text in view.
 *  - Suspicion, which holds back automatic acceptance, was worked out on the whole text.
 * What pulls the other way, and so far weighs more:
 *  - The measured dictionary has seen a fifth less text than the real one.
 *  - Undecided words count against it, also those that are mistakes in the text.
 *  - Words entered by hand count only as far as the text has them.
 * It says nothing about text of quite another kind; `auditText` does.
 */
export function measure(project: Project, lexicon: Lexicon, states: readonly WordState[], options: MeasureOptions = {}): ReportCard | null {
  const textWords = lexicon.tokens.length;
  if (textWords === 0) return null;
  const { entries } = lexicon;
  const { language, review } = project;
  const seed = options.seed ?? 1;
  const compiled = options.compiled ?? compileDictionary(project, lexicon, states);
  const recognition = indexRecognition(project, lexicon);
  const chances = chancesFrom(recognition, states, review);
  const { heldOut, folds } = planFolds(lexicon);

  /** Recognition of one fold by dictionaries made from growing parts of all the others. */
  const holdOut = (held: readonly Passage[], training: readonly Passage[]): Step[] => {
    const test = countWords(held, lexicon.tokens, new Uint32Array(entries.length));
    // Refused words are the ones a spell checker is meant to underline.
    const subject = entries.filter((e) => test[e.id]! > 0 && states[e.id] !== 'no').map((e) => e.id);
    if (subject.length === 0) return [];
    const seen = new Uint32Array(entries.length);
    let used = 0;
    let trainedOn = 0;
    return CURVE.map((part) => {
      const upTo = Math.round(part * training.length);
      const added = training.slice(used, upTo);
      used = upTo;
      countWords(added, lexicon.tokens, seen);
      trainedOn += size(added);
      const known = chances(seen);
      let words = 0;
      let knownWords = 0;
      let knownDistinct = 0;
      for (const id of subject) {
        words += test[id]!;
        knownWords += known[id]! * test[id]!;
        knownDistinct += known[id]!;
      }
      return { words: trainedOn, running: knownWords / words, distinct: knownDistinct / subject.length };
    });
  };
  const results = folds
    .map((held, f) => holdOut(held, shuffled(folds.flatMap((passages, other) => (other === f ? [] : passages)), seed + f)))
    .filter((steps) => steps.length > 0);
  const running = spread(results.map((steps) => steps.at(-1)!.running));

  const points: CurvePoint[] = [];
  CURVE.forEach((_, step) => {
    const words = Math.round(mean(results.map((steps) => steps[step]!.words)));
    // In a very short text several steps can come down to the same passages.
    if (words > (points.at(-1)?.words ?? 0)) points.push({ words, running: mean(results.map((steps) => steps[step]!.running)) });
  });
  const passages = folds.reduce((sum, fold) => sum + fold.length, 0);
  const doubled = passages >= FORECAST_PASSAGES && textWords >= FORECAST_WORDS ? forecastDouble(points) : null;

  const now = coverageOf(recognition, states, review.includeOpen).known;
  const card: Omit<ReportCard, 'grade'> = {
    format: 'spellseed-report',
    version: '1.0',
    language: language.tag,
    textWords,
    distinctWords: entries.length,
    heldOut,
    folds: folds.length,
    running,
    distinct: spread(results.map((steps) => steps.at(-1)!.distinct)),
    falseAlarmsPerPage: falseAlarms(running.value),
    typosCaught: share(
      typosCaught(
        entries.filter((e) => now[e.id] && states[e.id] !== 'no'),
        entries,
        createChecker(compiled.aff, compiled.dic).check,
        language.casing,
        seed,
      ),
    ),
    curve: points.map((p) => ({ words: p.words, running: share(p.running) })),
    forecastDouble: doubled === null ? null : share(doubled),
    dictionary: compiled.stats,
  };
  return { ...card, grade: gradeOf(card) };
}

const size = (passages: readonly Passage[]): number => passages.reduce((sum, p) => sum + p.end - p.start, 0);

/** Adds the words of some passages to `counts`. */
function countWords(passages: readonly Passage[], tokens: Uint32Array, counts: Uint32Array): Uint32Array {
  for (const { start, end } of passages) for (let i = start; i < end; i++) counts[tokens[i]!]!++;
  return counts;
}

/** So that a small part of the training text is a fair sample of all of it and not just its beginning. */
function shuffled<T>(items: readonly T[], seed: number): T[] {
  const out = [...items];
  const random = seededRandom(seed);
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}
