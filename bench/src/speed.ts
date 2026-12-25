import { availableParallelism, cpus, platform, totalmem, type as system } from 'node:os';
import { defaultLanguage } from '@spellseed/core';
import { millionWords, wayToDictionary, type Step, type TextFile } from '../../packages/core/test/scale/way.ts';
import { fetchPinned } from './download.ts';
import { languages } from './languages.ts';
import { readTreebank } from './treebank.ts';
import { amount, table } from './wording.ts';

export interface SpeedResult {
  what: string;
  words: number;
  distinct: number;
  /** The run in the middle of three, step by step. */
  steps: Step[];
}

const RUNS = 3;
/** The language with the most text in this benchmark. */
const REAL = 'et';

export async function measureSpeed(): Promise<SpeedResult[]> {
  const { name, tag, treebank } = languages.find((language) => language.tag === REAL)!;
  const { sentences } = readTreebank(new TextDecoder().decode(await fetchPinned(treebank, treebank.train)));
  const real = { name: `${tag}.txt`, bytes: new TextEncoder().encode(sentences.map(({ text }) => text).join('\n')) };
  return [
    middleRun('Made-up text in ten files', millionWords(), 'qaa'),
    middleRun(`${name}, the whole training part in one file`, [real], tag),
  ];
}

function middleRun(what: string, files: readonly TextFile[], tag: string): SpeedResult {
  const runs = Array.from({ length: RUNS }, () => {
    const { steps, lexicon } = wayToDictionary(files, defaultLanguage(tag));
    return { what, words: lexicon.totalTokens, distinct: lexicon.entries.length, steps };
  });
  return runs.sort((a, b) => totalOf(a.steps) - totalOf(b.steps))[Math.floor(RUNS / 2)]!;
}

const totalOf = (steps: readonly Step[]): number => steps.reduce((sum, { ms }) => sum + ms, 0);
const seconds = (ms: number): string => (ms / 1000).toFixed(ms < 95 ? 2 : 1);

export function speedPage(results: readonly SpeedResult[], run: { minutes: number; jobs: number }): string {
  const [first] = results;
  const toDictionary = ({ steps }: SpeedResult): Step[] => steps.slice(0, -1);
  return `# How long it takes

Written by \`npm run bench\`. These numbers depend on the computer and on what else it is doing, so they
change from run to run. All others are in [RESULTS.md](RESULTS.md).

Computer: ${cpus()[0]?.model.trim() ?? 'unknown processor'}, ${availableParallelism()} cores, ${Math.round(totalmem() / 2 ** 30)} GB of memory,
${system()} (${platform()}), Node ${process.versions.node}. The program uses one core.

From text files to a finished dictionary, ${amount(first!.words)} running words took ${seconds(totalOf(toDictionary(first!)))} seconds.
Each number is from the middle one of ${RUNS} runs.

${table(
    ['Seconds', ...results.map(({ what }) => what)],
    [
      ['Running words', ...results.map(({ words }) => amount(words))],
      ['Different words', ...results.map(({ distinct }) => amount(distinct))],
      ...toDictionary(first!).map(({ name }, i) => [capital(name), ...results.map(({ steps }) => seconds(steps[i]!.ms))]),
      ['**From files to dictionary**', ...results.map((result) => `**${seconds(totalOf(toDictionary(result)))}**`)],
      [capital(first!.steps.at(-1)!.name), ...results.map(({ steps }) => seconds(steps.at(-1)!.ms))],
    ],
  )}

The made-up text has the word frequencies of a real language and ten endings. Its purpose is its size: no
text in this benchmark is that long.

The benchmark itself, without downloading, took ${Math.max(1, Math.round(run.minutes))} ${Math.round(run.minutes) > 1 ? 'minutes' : 'minute'} with ${run.jobs} ${run.jobs > 1 ? 'languages at a time' : 'language at a time'}.
`;
}

const capital = (text: string): string => text[0]!.toUpperCase() + text.slice(1);
