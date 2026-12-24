/**
 * Text whose vocabulary is known completely, so that an estimate can be held against the truth.
 *
 * Words are drawn from a Zipf distribution, as in every human language. With `topics`, each source
 * has favourites of its own among the rarer words, as real books do.
 */
import { createChecker } from '@spellseed/checker';
import { compileDictionary } from '../../src/hunspell/index.ts';
import { measure } from '../../src/measure/index.ts';
import { wordStates } from '../../src/review/index.ts';
import type { Pattern, Project, ReportCard, ReviewSettings } from '../../src/types.ts';
import { seededRandom } from '../../src/util.ts';
import { decide, lexicon, project } from '../review/helpers.ts';

export interface World {
  /** Text of one source. The same seed gives the same text. */
  write(words: number, seed: number): string[];
}

export function world(options: { vocabulary: number; zipf: number; topics?: number; endings?: string[] }): World {
  const { vocabulary, zipf, topics = 0, endings = [''] } = options;
  const random = seededRandom(vocabulary);
  const pick = (s: string): string => s[Math.floor(random() * s.length)]!;
  const stems = new Set<string>();
  while (stems.size < vocabulary) {
    let stem = '';
    for (let i = 0; i < 1 + random() * 2 + (stems.size / vocabulary) * 2; i++) stem += pick('ptkbdgmnlrsvzh') + pick('aeiou') + (random() < 0.3 ? pick('nrlsk') : '');
    stems.add(stem);
  }
  const words = [...stems];
  const drawStem = zipfian(vocabulary, zipf);
  const drawEnding = zipfian(endings.length, 1);
  const common = 300;
  return {
    write(count, seed) {
      const r = seededRandom(seed);
      const favourites = Math.floor(r() * vocabulary);
      return Array.from({ length: count }, () => {
        let rank = drawStem(r());
        if (rank >= common && r() < topics) rank = common + ((Math.floor(rank / 20) + favourites) % (vocabulary - common));
        return words[rank]! + endings[drawEnding(r())]!;
      });
    },
  };
}

function zipfian(size: number, exponent: number): (u: number) => number {
  const upTo = new Float64Array(size);
  let sum = 0;
  for (let i = 0; i < size; i++) upTo[i] = sum += (i + 2.7) ** -exponent;
  return (u) => {
    let low = 0;
    let high = size - 1;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (upTo[middle]! > u * sum) high = middle;
      else low = middle + 1;
    }
    return low;
  };
}

export interface Experiment {
  report: ReportCard;
  /** What the finished dictionary really recognises in 100,000 words of new sources. */
  truth: number;
}

/** Builds a project from generated text, lets a reviewer work on it, measures, and finds out the truth. */
export function experiment(
  from: World,
  options: { words: number; sources: number; seed: number; reviewed: number; review?: Partial<ReviewSettings>; pattern?: (stems: Map<string, number>) => Pattern },
): Experiment {
  const texts = Array.from({ length: options.sources }, (_, i) => from.write(Math.round(options.words / options.sources), options.seed * 100 + i));
  const lex = lexicon(texts);
  // The reviewer works from the most frequent word down until the time is up.
  const frequent = [...lex.entries].sort((a, b) => b.count - a.count || a.id - b.id).slice(0, options.reviewed);
  const counts = new Map(lex.entries.map((e) => [e.word, e.count]));
  const p: Project = project({
    decisions: decide('yes', ...frequent.map((e) => e.word)),
    review: options.review,
    patterns: options.pattern ? [options.pattern(counts)] : [],
  });
  const states = wordStates(p, lex, []);
  const compiled = compileDictionary(p, lex, states);
  const report = measure(p, lex, states, { compiled })!;
  const { check } = createChecker(compiled.aff, compiled.dic);
  let known = 0;
  let all = 0;
  for (let i = 0; i < 20; i++) {
    for (const word of from.write(5000, 1_000_000 + options.seed * 100 + i)) {
      all++;
      if (check(word)) known++;
    }
  }
  return { report, truth: known / all };
}
