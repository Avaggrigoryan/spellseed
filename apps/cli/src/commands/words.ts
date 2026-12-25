import path from 'node:path';
import {
  compareWords, decisionsApart, importWordList, ImportError, reviewQueue, timesWritten, wordKey, type Project, type QueueOrder, type WordState,
} from '@spellseed/core';
import type { Arguments, Command, Outcome } from '../command.ts';
import { CliError, FINE, PROBLEM_FOUND, UsageError } from '../errors.ts';
import { locate, look } from '../files/paths.ts';
import { saveProject, type OpenProject } from '../files/project.ts';
import { readBytes } from '../files/read.ts';
import { writeFileSafely } from '../files/write.ts';
import { applyAnswers, decisionFor, type Answer, type AnswerSummary } from '../project/change.ts';
import { openWithTexts, TEXT_OPTION } from '../project/open.ts';
import { readSheet, writeSheet, type SheetFormat, type SheetRow } from '../project/sheet.ts';
import { knownNow, View } from '../project/view.ts';
import { asWord, explain, sentenceAround } from '../project/words.ts';
import type { Surroundings } from '../surroundings.ts';
import { count, harmless, number, ofHundred, quoted, Terminal } from '../terminal.ts';
import { today } from '../today.ts';

/** How many words are shown when nobody asks for more. */
const A_SCREENFUL = 30;

const LISTS = {
  open: { states: ['open', 'later'], title: 'waiting for an answer' },
  yes: { states: ['yes', 'auto'], title: 'accepted' },
  no: { states: ['no'], title: 'refused' },
} as const satisfies Record<string, { states: readonly WordState[]; title: string }>;

type ListName = keyof typeof LISTS;

interface ListedWord {
  id: number;
  word: string;
  count: number;
  state: WordState;
}

/** The words of one list. Those to be answered come in the order asked for, the others most frequent first. */
function listWords(view: View, list: ListName, order: QueueOrder): ListedWord[] {
  const { lexicon, suspicions, states, coverage, project } = view;
  const { casing } = project.language;
  const describe = (id: number): ListedWord => {
    const { word, count: seen } = lexicon.entries[id]!;
    const decision = decisionFor(project, word, lexicon);
    // A yes is about one spelling, and the texts may show the word in another one by now.
    return { id, word: decision?.verdict === 'yes' ? decision.word : word, count: seen, state: states[id]! };
  };
  if (list === 'open') return reviewQueue(lexicon, suspicions, states, order, coverage.known).map(describe);

  const wanted: readonly WordState[] = LISTS[list].states;
  const inTexts = lexicon.entries.filter(({ id }) => wanted.includes(states[id]!)).map(({ id }) => describe(id));
  const apart = decisionsApart(project, lexicon).filter(({ verdict }) => verdict === list).map(({ word, verdict }): ListedWord => {
    const entry = lexicon.entries[lexicon.byKey.get(wordKey(word, casing)) ?? -1];
    return { id: -1, word, count: entry ? timesWritten(word, entry, casing) : 0, state: verdict };
  });
  return [...inTexts, ...apart]
    .sort((a, b) => (order === 'alphabet' ? 0 : b.count - a.count) || compareWords(a.word, b.word));
}

function sentenceOf(view: View, { id }: ListedWord): { before: string; word: string; after: string } | null {
  const sample = view.lexicon.entries[id]?.samples[0];
  if (sample === undefined) return null;
  return sentenceAround(view.lexicon.sources[sample.source]!.text, sample.start, sample.end);
}

/** A table is made for passing round, so sentences of private texts stay out of it unless somebody asks for them. */
function sheetRow(view: View, listed: ListedWord, withPrivate: boolean): { row: SheetRow; isPrivate: boolean } {
  const decision = decisionFor(view.project, listed.word, view.lexicon);
  const samples = view.lexicon.entries[listed.id]?.samples ?? [];
  const mayGo = new Set(view.project.sources.filter(({ shareText }) => withPrivate || shareText).map(({ id }) => id));
  const sample = samples.find(({ source }) => mayGo.has(view.lexicon.sources[source]!.id));
  const sentence = sample && sentenceAround(view.lexicon.sources[sample.source]!.text, sample.start, sample.end);
  const row = {
    word: listed.word,
    count: listed.count,
    why: explain(view.suspicions[listed.id]),
    sentence: sentence ? sentence.before + sentence.word + sentence.after : '',
    answer: decision?.verdict ?? '',
    correction: decision?.fix ?? '',
    note: decision?.note ?? '',
  };
  return { row, isPrivate: sample === undefined && samples.length > 0 };
}

function exportSheet(target: string, rows: SheetRow[], force: boolean, around: Surroundings): void {
  const format: SheetFormat = target.toLowerCase().endsWith('.csv') ? 'csv' : 'tsv';
  if (target === '-') {
    around.out.write(writeSheet(rows, format, false));
    return;
  }
  const file = locate(target, around);
  if (!force && look(file) !== null) throw new UsageError(`"${target}" exists already.`, 'Choose another name, or add --force to replace it.');
  writeFileSafely(file, new TextEncoder().encode(writeSheet(rows, format, true)), target, around.platform);
}

/** One word per line, with or without counts, or the .dic file of another dictionary. "-" reads what is piped in. */
function readList(file: string, verdict: 'yes' | 'no', project: Project, around: Surroundings): { answers: Answer[]; notWords: string[] } {
  const bytes = file === '-' ? around.input() : readBytes(file, around);
  try {
    const list = importWordList(path.basename(file), bytes);
    if (list.needsEncoding) throw new CliError(`${file} is not Unicode text.`, 'Save it again as UTF-8.');
    const answers: Answer[] = [];
    const notWords: string[] = [];
    for (const { word: typed } of list.words) {
      const word = asWord(typed, project.language);
      if (word === null) notWords.push(typed);
      else answers.push({ word, verdict });
    }
    return { answers, notWords };
  } catch (error) {
    if (error instanceof ImportError) throw new CliError(`${file}: ${error.message}`);
    throw error;
  }
}

interface Changes {
  answers: Answer[];
  empty: number;
  problems: string[];
}

function readChanges(args: Arguments, project: Project, around: Surroundings): Changes | null {
  const changes: Changes = { answers: [], empty: 0, problems: [] };
  const sheet = args.text('import');
  if (sheet !== undefined) {
    const { answers, empty, problems } = readSheet(readBytes(sheet, around), sheet, project.language);
    changes.answers.push(...answers);
    changes.empty = empty;
    changes.problems.push(...problems.map(({ line, text }) => `Line ${line}: ${text}`));
  }
  for (const [option, verdict] of [['accept', 'yes'], ['reject', 'no']] as const) {
    const file = args.text(option);
    if (file === undefined) continue;
    const { answers, notWords } = readList(file, verdict, project, around);
    changes.answers.push(...answers);
    changes.problems.push(...notWords.map((word) => `${file}: "${harmless(word)}" is not one word in this language.`));
  }
  return ['import', 'accept', 'reject'].some((name) => args.has(name)) ? changes : null;
}

function change(open: OpenProject, args: Arguments, changes: Changes, around: Surroundings): Outcome {
  const { project, name } = open;
  const before = new View(project);
  const knownBefore = before.coverage.running;
  const summary = applyAnswers(project, changes.answers, { at: today(around.env), by: args.text('by') }, before.lexicon);
  const after = before.after(project);
  saveProject(open, around, after.lexicon);
  const { changedTheirMind, ...counts } = summary;
  return {
    exitCode: changes.problems.length > 0 ? PROBLEM_FOUND : FINE,
    data: {
      project: name, ...counts, changedTheirMind, empty: changes.empty, problems: changes.problems,
      known: { before: knownBefore, after: after.coverage.running },
    },
    print(terminal: Terminal) {
      printSummary(terminal, summary, changes);
      terminal.line();
      terminal.text(knownNow(after, knownBefore));
    },
  };
}

function printSummary(terminal: Terminal, summary: AnswerSummary, { empty, problems }: Changes): void {
  const { yes, no, later, open, unchanged, changedTheirMind } = summary;
  terminal.table([
    [number(yes), 'accepted'],
    [number(no), 'refused'],
    ...(later > 0 ? [[number(later), 'put off until later']] : []),
    ...(open > 0 ? [[number(open), 'answers taken back']] : []),
    ...(unchanged > 0 ? [[number(unchanged), 'answered the same way before']] : []),
    ...(empty > 0 ? [[number(empty), empty === 1 ? 'row without an answer' : 'rows without an answer']] : []),
  ], [{ right: true }], 0);
  if (changedTheirMind.length > 0) {
    terminal.text(`The answer was a different one before: ${changedTheirMind.slice(0, 10).map(harmless).join(', ')}${changedTheirMind.length > 10 ? ' ...' : ''}`);
  }
  if (problems.length > 0) {
    terminal.line();
    terminal.heading(`${count(problems.length, 'line')} could not be used`);
    for (const problem of problems.slice(0, 20)) terminal.text(harmless(problem), 2, 4);
    if (problems.length > 20) terminal.line(`  and ${number(problems.length - 20)} more`);
  }
}

export const wordsCommand: Command = {
  name: 'words',
  usage: '<project>',
  summary: 'List words, and answer which ones belong into the dictionary.',
  about: [
    'Without options it lists the words that wait for an answer, the most useful ones first.',
    'To answer them in a spreadsheet: write a table with --export, fill in the column "answer" with yes, no or later, and read it back with --import. In "correction" goes the right spelling of a word that is refused. It is accepted at the same time.',
    'Lists with one word per line can be accepted or refused as a whole with --accept and --reject. A later answer replaces an earlier one.',
  ],
  options: [
    { name: 'open', about: 'Words waiting for an answer. This is what you get without any option.' },
    { name: 'yes', about: 'Words that are accepted.' },
    { name: 'no', about: 'Words that are refused.' },
    { name: 'order', value: '<order>', about: 'useful (most frequent first), suspicious or alphabet.' },
    { name: 'limit', value: '<number>', about: `How many words to list. On the screen it is ${A_SCREENFUL} if you do not say.` },
    { name: 'export', value: '<file>', about: 'Write the list as a table, .tsv or .csv, with one example sentence for each word. - writes to the screen.' },
    { name: 'private-sentences', about: 'With --export and --text: also write sentences of private texts into the table.' },
    { name: 'import', value: '<file>', about: 'Read the answers from such a table.' },
    { name: 'accept', value: '<file>', about: 'Accept all words in a list: one per line, or the .dic file of another dictionary. - reads what is piped in.' },
    { name: 'reject', value: '<file>', about: 'Refuse all words in a list.' },
    { name: 'by', value: '<name>', about: 'Write a name next to the answers. Without it, nobody is named.' },
    { name: 'force', about: 'Replace a table that exists already.' },
    TEXT_OPTION,
  ],
  examples: [
    { line: 'spellseed words welsh --export welsh-words.csv --limit 200', about: 'The 200 most useful words, for a spreadsheet.' },
    { line: 'spellseed words welsh --import welsh-words.csv', about: 'The same table, filled in.' },
    { line: 'spellseed words welsh --accept names.txt', about: 'A list of names that are all right.' },
  ],
  takes: { atLeast: 1, atMost: 1 },

  run(args, around) {
    const lists = (Object.keys(LISTS) as ListName[]).filter((name) => args.has(name));
    if (lists.length > 1) throw new UsageError(`--${lists.join(' and --')} do not go together.`, 'Ask for one list at a time.');
    const order = args.oneOf('order', ['useful', 'suspicious', 'alphabet']) ?? 'useful';
    const limit = args.whole('limit', 1);
    const target = args.text('export');
    if (target !== undefined && args.has('json')) throw new UsageError('--export and --json do not go together.', '--json alone gives the same list to a program.');

    const open = openWithTexts(args, around);
    const { project, name } = open;
    const changes = readChanges(args, project, around);
    if (changes !== null) {
      if (target !== undefined || lists.length > 0) throw new UsageError('Reading answers and listing words are two steps.', 'Use two commands, one after the other.');
      return change(open, args, changes, around);
    }

    const view = new View(project);
    const list = lists[0] ?? 'open';
    const all = listWords(view, list, order);
    const wanted = limit === undefined ? all : all.slice(0, limit);
    if (target !== undefined) {
      const rows = wanted.map((listed) => sheetRow(view, listed, args.has('private-sentences')));
      exportSheet(target, rows.map(({ row }) => row), args.has('force'), around);
      const left = rows.filter(({ isPrivate }) => isPrivate).length;
      // The table itself is on the way to another program then.
      if (target === '-') return { data: {}, print: () => sayPrivate(new Terminal(around.err, around.env), left) };
      return { data: {}, print: (terminal) => printExported(terminal, target, wanted.length, all.length, left, name) };
    }
    return {
      data: {
        project: name, list, total: all.length,
        words: wanted.map((listed) => ({
          word: listed.word, count: listed.count, state: listed.state,
          reasons: view.suspicions[listed.id]?.reasons ?? [], correction: decisionFor(project, listed.word, view.lexicon)?.fix ?? null,
        })),
      },
      print: (terminal) => printList(terminal, view, list, limit === undefined ? all.slice(0, A_SCREENFUL) : wanted, all.length, name),
    };
  },
};

function sayPrivate(terminal: Terminal, left: number): void {
  if (left === 0) return;
  terminal.text(`${count(left, 'word')} ${left === 1 ? 'has' : 'have'} no example, because ${left === 1 ? 'it stands' : 'they stand'} only in private texts. To write those sentences into the table too, add --private-sentences.`);
}

function printExported(terminal: Terminal, target: string, rows: number, total: number, left: number, name: string): void {
  terminal.line(`Wrote ${count(rows, 'word')}${rows < total ? ` of ${number(total)}` : ''} to ${target}`);
  sayPrivate(terminal, left);
  terminal.text('Open it in a spreadsheet and write yes, no or later into the column "answer". Refused words can get their right spelling in "correction". Rows left empty stay open.');
  terminal.line();
  terminal.line('Then bring the answers back:');
  terminal.line(`  spellseed words ${quoted(name)} --import ${quoted(target)}`);
}

function printList(terminal: Terminal, view: View, list: ListName, shown: ListedWord[], total: number, name: string): void {
  if (total === 0) {
    terminal.line(list === 'open' ? 'No words are waiting for an answer.' : `No words are ${LISTS[list].title}.`);
    return;
  }
  terminal.heading(`${count(total, 'word')} ${LISTS[list].title}`);
  terminal.line();
  for (const listed of shown) {
    const decision = decisionFor(view.project, listed.word, view.lexicon);
    const about = [
      listed.state === 'auto' ? 'accepted without asking' : '',
      decision?.fix === undefined ? '' : `should be ${decision.fix}`,
      decision?.note ?? '',
      list === 'open' ? explain(view.suspicions[listed.id]) : '',
      list === 'open' && listed.state === 'later' ? 'put off' : '',
    ].filter(Boolean).join('; ');
    terminal.text(`${terminal.bold(harmless(listed.word))}  ${count(listed.count, 'time')}${about === '' ? '' : `  ${harmless(about)}`}`, 2, 4);
    const sentence = list === 'open' ? sentenceOf(view, listed) : null;
    if (sentence !== null) terminal.text(`${harmless(sentence.before)}${terminal.underlined(harmless(sentence.word))}${harmless(sentence.after)}`, 4);
  }
  terminal.line();
  if (shown.length < total) terminal.text(`These are ${number(shown.length)} of ${number(total)}. To see more, add --limit ${number(Math.min(total, shown.length * 10)).replaceAll(',', '')}`);
  if (list === 'open') {
    terminal.line('To answer them in a spreadsheet:');
    terminal.line(`  spellseed words ${quoted(name)} --export words.csv`);
  }
}
