import { readFile, writeFile } from 'node:fs/promises';
import { availableParallelism } from 'node:os';
import { parseArgs } from 'node:util';
import { fetchPinned, isKept } from './download.ts';
import type { LanguageResult, Part, ReferenceResult } from './experiments.ts';
import { figure } from './figure.ts';
import { languages, references, type Pinned, type PinnedFile } from './languages.ts';
import { resultsPage, type Results } from './report.ts';
import { runTasks } from './run.ts';
import { measureSpeed, speedPage } from './speed.ts';
import { amount, points, table } from './wording.ts';

const HELP = `Measures Spellseed on real languages.

  npm run bench                everything; writes bench/RESULTS.md, results.json, known-share.svg and SPEED.md
  npm run bench -- --quick     three languages, compared with bench/results.json; writes nothing

  --only tr,cy     only these languages; prints a summary and writes nothing
  --on dev         try the dictionaries on the development part instead of the test part; writes nothing
  --jobs 2         how many languages to work on at once
  --help           this text

The texts are downloaded the first time and kept in bench/.cache.`;

const QUICK = ['ta', 'tr', 'cy'];
const HERE = new URL('../', import.meta.url);

export async function main(args: string[]): Promise<void> {
  const { values } = parseArgs({
    args,
    options: {
      quick: { type: 'boolean', default: false },
      only: { type: 'string' },
      on: { type: 'string', default: 'test' },
      jobs: { type: 'string', default: String(Math.max(1, Math.min(8, availableParallelism() - 1))) },
      help: { type: 'boolean', short: 'h', default: false },
    },
  });
  if (values.help) return console.log(HELP);
  const jobs = Number(values.jobs);
  if (!Number.isInteger(jobs) || jobs < 1) throw new Error('--jobs needs a whole number, 1 or more.');
  if (values.on !== 'test' && values.on !== 'dev') throw new Error('--on can be "test" or "dev".');
  const part: Part = values.on;
  const wanted = values.only?.split(',').map((tag) => tag.trim()) ?? (values.quick ? QUICK : null);
  const unknown = wanted?.filter((tag) => !languages.some((language) => language.tag === tag)) ?? [];
  if (unknown.length > 0) throw new Error(`Not in bench/languages.json: ${unknown.join(', ')}. These are: ${languages.map(({ tag }) => tag).join(', ')}.`);

  const chosen = languages.filter(({ tag, treebank }) => (wanted ? wanted.includes(tag) : true) && treebank[part]);
  const isWhole = !wanted && part === 'test';
  await fetchAll([...chosen, ...(isWhole ? references : [])].flatMap(filesOf));

  const start = performance.now();
  const total = chosen.length + (isWhole ? references.length : 0);
  let done = 0;
  const onDone = ({ tag }: { tag: string }) => {
    const { name } = [...languages, ...references].find((language) => language.tag === tag)!;
    console.log(`${String(++done).padStart(String(total).length)} of ${total}  ${name}`);
  };
  const languageTasks = chosen.map(({ tag }) => ({ kind: 'language' as const, tag, part }));
  const found: LanguageResult[] = await runTasks(languageTasks, jobs, onDone);
  if (!isWhole) {
    console.log(`\n${summary(found, part)}`);
    if (part === 'test') console.log(await comparison(found));
    return;
  }
  const others: ReferenceResult[] = await runTasks(references.map(({ tag }) => ({ kind: 'reference' as const, tag })), jobs, onDone);
  const minutes = (performance.now() - start) / 60_000;

  const results: Results = { languages: found, references: others };
  await write('results.json', `${JSON.stringify(results, null, 1)}\n`);
  await write('RESULTS.md', resultsPage(results));
  await write('known-share.svg', figure(found));
  console.log('Measuring the speed. Other programs that are busy now make these numbers worse.');
  await write('SPEED.md', speedPage(await measureSpeed(), { minutes, jobs }));
}

async function write(name: string, text: string): Promise<void> {
  await writeFile(new URL(name, HERE), text);
  console.log(`Wrote bench/${name}`);
}

function filesOf({ treebank, judge }: { treebank: Pinned & Partial<Record<'train' | 'dev' | 'test', PinnedFile>>; judge?: Pinned & { aff: PinnedFile; dic: PinnedFile } }) {
  return [
    ...[treebank.train, treebank.dev, treebank.test].flatMap((file) => (file ? [{ from: treebank, file }] : [])),
    ...(judge ? [{ from: judge, file: judge.aff }, { from: judge, file: judge.dic }] : []),
  ];
}

/** One after the other, before the work begins, so that a missing connection shows at once. */
async function fetchAll(files: { from: Pinned; file: PinnedFile }[]): Promise<void> {
  const missing: typeof files = [];
  for (const { from, file } of files) if (!(await isKept(from, file))) missing.push({ from, file });
  if (missing.length === 0) return;
  const megabytes = missing.reduce((sum, { file }) => sum + file.bytes, 0) / 1e6;
  console.log(`Downloading ${missing.length} ${missing.length === 1 ? 'file' : 'files'} from GitHub, ${Math.ceil(megabytes)} MB. They have licences of their own, see bench/README.md.`);
  for (const { from, file } of missing) await fetchPinned(from, file);
}

function summary(found: readonly LanguageResult[], part: Part): string {
  return `Known words of 100 in the ${part} part, which the program had not seen:\n\n${table(
    ['Language', 'Words of text', 'Automatic rule', 'Every word accepted', 'After 500 answers', 'Existing dictionary'],
    found.map(({ name, text, automatic, everything, review, audit }) => [
      name, amount(text.trainWords), points(automatic.known), points(everything.known),
      points(review?.find(({ answers }) => answers === 500)?.known), points(audit?.known),
    ]),
  )}\n`;
}

/** Tells whether this run gave the same numbers as the published one. */
async function comparison(found: readonly LanguageResult[]): Promise<string> {
  const text = await readFile(new URL('results.json', HERE), 'utf8').catch(() => null);
  if (text === null) return 'There is no bench/results.json to compare this with.';
  const published = (JSON.parse(text) as Results).languages;
  const changed = found.filter((result) => JSON.stringify(result) !== JSON.stringify(published.find(({ tag }) => tag === result.tag)));
  return changed.length === 0
    ? 'Every number is the same as in bench/results.json.'
    : `These languages gave other numbers than bench/results.json: ${changed.map(({ name }) => name).join(', ')}. Has the program changed since? Then "npm run bench" writes new ones.`;
}
