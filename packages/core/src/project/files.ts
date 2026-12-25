import type {
  CleanSettings, Decision, Difference, DifferenceSide, FormOp, LanguageSettings, Lexicon, Pattern, PatternMember, Project, ProjectInfo, ReviewSettings, Source,
} from '../types.ts';
import { buildLexicon } from '../text/lexicon.ts';
import { compareWords } from '../util.ts';
import { countsOf } from './add.ts';
import { DEFAULT_CLEAN, DEFAULT_INFO, DEFAULT_LANGUAGE, DEFAULT_REVIEW } from './create.ts';
import { mergeDecision, mergeMember } from './decisions.ts';
import { differenceKey, inFixedOrder, memberAnswer } from './differences.ts';
import { ProjectError } from './errors.ts';
import { fileNameForId, idFromFileName, idProblem } from './ids.ts';
import { Fields, inOrder, isObject, parseJson, writeJson } from './json.ts';
import { reportFromJson, reportToJson } from './report.ts';
import { readTable, writeTable } from './tsv.ts';
import { readZip, writeZip, ZipError, type ReadZipOptions } from './zip.ts';

/** A project as a folder of small text files (spec/project-format.md), and the same folder as one zip. */

const FORMAT = 'spellseed-project';
const MAIN = 'spellseed.json';
const WORDS = 'words.tsv';
const COUNTS = 'counts.tsv';
const REPORT = 'report.json';
const DIFFERENCES = 'differences.json';

const ROOT_KEYS = ['format', 'version', 'language', 'info', 'clean', 'review', 'sources'] as const;
/** Held in other files, so never written into spellseed.json. */
const ELSEWHERE = ['decisions', 'patterns', 'sharedCounts', 'differences', 'differencesMore', 'report'] as const;
const LANGUAGE_KEYS = [
  'tag', 'name', 'englishName', 'direction', 'wordChars', 'edgeChars', 'ignoreChars', 'apostrophe', 'casing', 'splitAtHyphen',
  'knownLetters',
] as const;
const INFO_KEYS = ['title', 'description', 'authors', 'licence', 'homepage', 'version', 'addonId'] as const;
const CLEAN_KEYS = ['dedupeLines', 'fixMixedScripts', 'replacements', 'excludedLines'] as const;
const REVIEW_KEYS = ['autoAccept', 'autoMinCount', 'autoMaxSuspicion', 'includeOpen'] as const;
const SOURCE_KEYS = ['id', 'title', 'author', 'licence', 'permission', 'shareText', 'sha256', 'words'] as const;
const PATTERN_KEYS = ['name', 'example', 'ops', 'enabled'] as const;
const WORD_COLUMNS = ['word', 'verdict', 'nosuggest', 'fix', 'by', 'at', 'note'] as const;
const DIFFERENCE_KEYS = ['kind', 'pattern', 'word', 'path', 'id', 'renamed', 'sides', 'settled'] as const;
const ANSWER_KEYS = ['verdict', 'forms', 'noSuggest', 'fix', 'by', 'at', 'note'] as const;
const MEMBER_COLUMNS = ['word', 'verdict', 'except', 'via'] as const;

export interface ProjectFilesOptions {
  /** false leaves out every text, whatever the sources say. */
  texts?: boolean;
  /**
   * The word list of this project, when the caller has it already. It is needed for counts.tsv
   * as soon as one text is left out, and is built here if it is missing.
   */
  lexicon?: Lexicon;
}

/** True for the files a project consists of, so a program can tell what it may replace or delete in a folder. */
export function isProjectPath(path: string): boolean {
  if (path === MAIN || path === WORDS || path === COUNTS || path === REPORT || path === DIFFERENCES) return true;
  const inFolder = /^(?:patterns\/([^/]+)\.(?:json|tsv)|texts\/([^/]+)\.txt)$/.exec(path);
  const name = inFolder?.[1] ?? inFolder?.[2];
  return name !== undefined && idFromFileName(name) !== null;
}

/* ---------- writing ---------- */

/** "sourceId:lineNumber" keys: by source, then by line as a number, so line 10 comes after line 9. */
function compareLineKeys(a: string, b: string): number {
  const split = (key: string): [string, number] => {
    const colon = key.lastIndexOf(':');
    return [key.slice(0, colon), Number(key.slice(colon + 1))];
  };
  const [idA, lineA] = split(a);
  const [idB, lineB] = split(b);
  return compareWords(idA, idB) || lineA - lineB || compareWords(a, b);
}

function checkIds(kind: string, items: readonly { id: string }[]): void {
  const seen = new Set<string>();
  for (const { id } of items) {
    const problem = seen.has(id) ? 'is used twice' : idProblem(id);
    if (problem !== null) throw new ProjectError('bad-id', `The ${kind} id ${JSON.stringify(id)} ${problem}.`);
    seen.add(id);
  }
}

function isWritten(source: Source, options: ProjectFilesOptions): boolean {
  return source.shareText && options.texts !== false && source.text !== undefined;
}

/** Counts of the whole project, because whoever opens it cannot count the texts that are left out. */
function countsToShare(project: Project, options: ProjectFilesOptions): ReadonlyMap<string, number> {
  const { sources, sharedCounts = new Map<string, number>() } = project;
  if (sources.length > 0 && sources.every((source) => isWritten(source, options))) return new Map();
  if (sources.every((source) => source.text === undefined)) return sharedCounts;
  return countsOf(project, (options.lexicon ?? buildLexicon(project)).entries);
}

function patternToJson(pattern: Pattern): string {
  const { id: _, members: __, ...rest } = pattern;
  const edge = (e: FormOp['pre']): unknown =>
    e.strip === '' && e.add === '' ? undefined : inOrder(e, ['strip', 'add']);
  return writeJson({
    ...inOrder(rest, PATTERN_KEYS),
    example: inOrder(pattern.example, ['base', 'forms']),
    ops: pattern.ops.map((op) => inOrder({ ...op, pre: edge(op.pre), suf: edge(op.suf) }, ['pre', 'suf', 'label'])),
  });
}

function differencesToJson(differences: readonly Difference[], more: Record<string, unknown> | undefined): string {
  const answer = (value: unknown, kind: Difference['kind']): unknown => {
    if (kind === 'setting' || !isObject(value)) return value;
    // The word stands beside the sides already.
    const { word: _, ...rest } = value;
    return inOrder(rest, ANSWER_KEYS);
  };
  const sorted = [...differences].sort((a, b) => compareWords(differenceKey(a), differenceKey(b)));
  return writeJson({
    differences: sorted.map((difference) => inOrder({
      ...difference,
      ...('sides' in difference && { sides: difference.sides.map((side) => inOrder({ ...side, answer: answer(side.answer, difference.kind) }, ['from', 'answer'])) }),
    }, DIFFERENCE_KEYS)),
    ...inOrder(more ?? {}, []),
  });
}

const DECISION_KEYS = ['word', 'verdict', 'noSuggest', 'fix', 'by', 'at', 'note'];

/** The columns that a newer version of the program, or somebody by hand, added to a table; in a fixed order. */
function extraColumns(rows: Iterable<object>, known: readonly string[]): string[] {
  const extra = new Set<string>();
  for (const row of rows) for (const key in row) if (!known.includes(key)) extra.add(key);
  return [...extra].sort(compareWords);
}

const extraCells = (row: object, columns: readonly string[]) => columns.map((key) => String((row as Record<string, unknown>)[key] ?? ''));

/** Reads those columns: puts what a line has in them into its object. `known` are the names that would be mistaken for something else. */
function extraReader(columns: readonly string[], known: readonly string[]): (cells: readonly string[], into: object) => void {
  const taken = new Set([...known, '__proto__']);
  const extra = columns.flatMap((name, i) => (taken.has(name) ? [] : [[name, i] as const]));
  return (cells, into) => {
    for (const [name, i] of extra) if (cells[i]) Object.assign(into, { [name]: cells[i] });
  };
}

export function projectToFiles(project: Project, options: ProjectFilesOptions = {}): Map<string, string> {
  checkIds('source', project.sources);
  checkIds('pattern', project.patterns);
  const files = new Map<string, string>();

  const root = Object.fromEntries(
    Object.entries(project).filter(([key]) => !(ELSEWHERE as readonly string[]).includes(key)),
  );
  files.set(MAIN, writeJson({
    ...inOrder(root, ROOT_KEYS),
    language: inOrder({
      ...project.language,
      knownLetters: project.language.knownLetters && [...new Set(project.language.knownLetters)].sort(compareWords),
    }, LANGUAGE_KEYS),
    info: inOrder(project.info, INFO_KEYS),
    clean: inOrder({
      ...project.clean,
      replacements: project.clean.replacements.map((r) => inOrder(r, ['from', 'to'])),
      excludedLines: [...new Set(project.clean.excludedLines)].sort(compareLineKeys),
    }, CLEAN_KEYS),
    review: inOrder(project.review, REVIEW_KEYS),
    sources: project.sources.map(({ text: _, ...source }) => inOrder(source, SOURCE_KEYS)),
  }));

  const extra = extraColumns(project.decisions.values(), DECISION_KEYS);
  const decisions = [...project.decisions.values()].sort((a, b) => compareWords(a.word, b.word));
  files.set(WORDS, writeTable([...WORD_COLUMNS, ...extra], decisions.map((d) => [
    d.word, d.verdict, d.noSuggest ? '1' : '', d.fix ?? '', d.by ?? '', d.at ?? '', d.note ?? '',
    ...extraCells(d, extra),
  ])));

  const counts = countsToShare(project, options);
  if (counts.size > 0) {
    const rows = [...counts].sort(([a], [b]) => compareWords(a, b)).map(([word, count]) => [word, String(count)]);
    files.set(COUNTS, writeTable(['word', 'count'], rows));
  }

  for (const pattern of project.patterns) {
    const path = `patterns/${fileNameForId(pattern.id)}`;
    const members = [...pattern.members].sort((a, b) => compareWords(a.word, b.word));
    files.set(`${path}.json`, patternToJson(pattern));
    const more = extraColumns(members, MEMBER_COLUMNS);
    files.set(`${path}.tsv`, writeTable([...MEMBER_COLUMNS, ...more], members.map((m) => [
      m.word, m.verdict, [...m.except].sort((x, y) => x - y).join(','), m.via ?? '', ...extraCells(m, more),
    ])));
  }

  for (const source of project.sources) {
    if (isWritten(source, options)) files.set(`texts/${fileNameForId(source.id)}.txt`, source.text!);
  }
  const { differences = [], differencesMore } = project;
  if (differences.length > 0 || differencesMore) files.set(DIFFERENCES, differencesToJson(differences, differencesMore));
  if (project.report) files.set(REPORT, reportToJson(project.report));

  return new Map([...files].sort(([a], [b]) => compareWords(a, b)));
}

/* ---------- reading ---------- */

function readLanguage(f: Fields): LanguageSettings {
  const d = DEFAULT_LANGUAGE;
  return {
    ...f.unknown(LANGUAGE_KEYS),
    tag: f.text('tag'),
    name: f.text('name'),
    ...f.optionalText('englishName'),
    direction: f.oneOf('direction', ['ltr', 'rtl'], d.direction),
    wordChars: f.text('wordChars', d.wordChars),
    edgeChars: f.text('edgeChars', d.edgeChars),
    ignoreChars: f.text('ignoreChars', d.ignoreChars),
    // null has a meaning here, so only a missing key takes the default.
    apostrophe: f.raw['apostrophe'] === null ? null : f.text('apostrophe', d.apostrophe),
    casing: f.oneOf('casing', ['default', 'turkic', 'none'], d.casing),
    splitAtHyphen: f.bool('splitAtHyphen', d.splitAtHyphen),
    ...(f.raw['knownLetters'] != null && { knownLetters: f.texts('knownLetters').map((letter) => letter.normalize('NFC')) }),
  };
}

function readInfo(f: Fields): ProjectInfo {
  const d = DEFAULT_INFO;
  return {
    ...f.unknown(INFO_KEYS),
    title: f.text('title', d.title),
    description: f.text('description', d.description),
    authors: f.texts('authors'),
    licence: f.text('licence', d.licence),
    ...f.optionalText('homepage'),
    version: f.text('version', d.version),
    ...f.optionalText('addonId'),
  };
}

function readClean(f: Fields): CleanSettings {
  return {
    ...f.unknown(CLEAN_KEYS),
    dedupeLines: f.bool('dedupeLines', DEFAULT_CLEAN.dedupeLines),
    fixMixedScripts: f.bool('fixMixedScripts', DEFAULT_CLEAN.fixMixedScripts),
    replacements: f.objects('replacements').map((r) => ({
      ...r.unknown(['from', 'to']), from: r.text('from'), to: r.text('to'),
    })),
    excludedLines: [...new Set(f.texts('excludedLines'))].sort(compareLineKeys),
  };
}

function readReview(f: Fields): ReviewSettings {
  return {
    ...f.unknown(REVIEW_KEYS),
    autoAccept: f.bool('autoAccept', DEFAULT_REVIEW.autoAccept),
    autoMinCount: f.number('autoMinCount', DEFAULT_REVIEW.autoMinCount),
    autoMaxSuspicion: f.number('autoMaxSuspicion', DEFAULT_REVIEW.autoMaxSuspicion),
    includeOpen: f.bool('includeOpen', DEFAULT_REVIEW.includeOpen),
  };
}

function readSource(f: Fields, files: ReadonlyMap<string, string>): Source {
  const id = f.text('id');
  const problem = idProblem(id);
  if (problem !== null) throw new ProjectError('bad-id', `the source id ${JSON.stringify(id)} ${problem}.`, MAIN);
  const text = files.get(`texts/${fileNameForId(id)}.txt`);
  return {
    ...f.unknown([...SOURCE_KEYS, 'text']),
    id,
    title: f.text('title', id),
    ...f.optionalText('author'),
    ...f.optionalText('licence'),
    ...f.optionalText('permission'),
    ...(text === undefined ? {} : { text: text.replace(/^\uFEFF/, '') }),
    shareText: f.bool('shareText', true),
    sha256: f.text('sha256', ''),
    words: f.number('words', 0),
  };
}

function readDecisions(text: string, differences: Difference[]): Map<string, Decision> {
  const table = readTable(text, WORDS, ['word', 'verdict']);
  const at = new Map(table.columns.map((name, i) => [name, i]));
  const readExtra = extraReader(table.columns, [...WORD_COLUMNS, 'noSuggest']);
  const decisions = new Map<string, Decision>();
  for (const { line, cells } of table.rows) {
    const cell = (name: string): string => cells[at.get(name) ?? -1] ?? '';
    const word = cell('word').normalize('NFC');
    const verdict = cell('verdict');
    const hidden = cell('nosuggest');
    if (word === '') throw new ProjectError('bad-table', 'there is no word on this line.', WORDS, line);
    if (verdict !== 'yes' && verdict !== 'no' && verdict !== 'later') {
      throw new ProjectError('bad-table', `the verdict has to be yes, no or later, not "${verdict}".`, WORDS, line);
    }
    if (hidden !== '' && hidden !== '1') {
      throw new ProjectError('bad-table', `nosuggest has to be 1 or empty, not "${hidden}".`, WORDS, line);
    }
    const decision: Decision = { word, verdict };
    if (hidden === '1') decision.noSuggest = true;
    if (cell('fix') !== '') decision.fix = cell('fix').normalize('NFC');
    if (cell('by') !== '') decision.by = cell('by');
    if (cell('at') !== '') decision.at = cell('at');
    if (cell('note') !== '') decision.note = cell('note');
    readExtra(cells, decision);
    // A line-by-line merge can leave a word with two lines. They count as two opinions.
    const twin = decisions.get(word);
    const merged = twin && mergeDecision(twin, decision, undefined, false);
    decisions.set(word, merged?.decision ?? decision);
    if (merged?.conflict) differences.push({ kind: 'word', word, sides: inFixedOrder([{ answer: twin! }, { answer: decision }]) });
  }
  return decisions;
}

function readCounts(text: string): Map<string, number> {
  const table = readTable(text, COUNTS, ['word', 'count']);
  const wordAt = table.columns.indexOf('word');
  const countAt = table.columns.indexOf('count');
  const counts = new Map<string, number>();
  for (const { line, cells } of table.rows) {
    const word = cells[wordAt]!.normalize('NFC');
    const count = Number(cells[countAt]);
    if (word === '') throw new ProjectError('bad-table', 'there is no word on this line.', COUNTS, line);
    if (!/^\d+$/.test(cells[countAt]!) || !Number.isSafeInteger(count) || count === 0) {
      throw new ProjectError('bad-table', 'the count has to be a whole number above 0.', COUNTS, line);
    }
    counts.set(word, Math.max(count, counts.get(word) ?? 0));
  }
  return counts;
}

/** `onTwins` hears of words that stand there twice with different answers. */
function readMembers(text: string, path: string, onTwins: (a: PatternMember, b: PatternMember) => void): PatternMember[] {
  const table = readTable(text, path, ['word', 'verdict']);
  const at = new Map(table.columns.map((name, i) => [name, i]));
  const readExtra = extraReader(table.columns, MEMBER_COLUMNS);
  const members = new Map<string, PatternMember | undefined>();
  for (const { line, cells } of table.rows) {
    const cell = (name: string): string => cells[at.get(name) ?? -1] ?? '';
    const word = cell('word').normalize('NFC');
    const verdict = cell('verdict');
    if (word === '') throw new ProjectError('bad-table', 'there is no word on this line.', path, line);
    if (verdict !== 'yes' && verdict !== 'no') {
      throw new ProjectError('bad-table', `the verdict has to be yes or no, not "${verdict}".`, path, line);
    }
    if (!/^(?:\d{1,6}(?:,\d{1,6})*)?$/.test(cell('except'))) {
      throw new ProjectError('bad-table', 'except has to be numbers with commas between them.', path, line);
    }
    const except = cell('except') === '' ? [] : cell('except').split(',').map(Number);
    const member: PatternMember = { word, verdict, except: [...new Set(except)].sort((x, y) => x - y) };
    if (cell('via') === 'bulk') member.via = 'bulk';
    readExtra(cells, member);
    const twin = members.get(word);
    const merged = members.has(word) ? mergeMember(twin, member, undefined, false) : { member, conflict: false };
    members.set(word, merged.member);
    if (merged.conflict) onTwins(twin!, member);
  }
  return [...members.values()].filter((m) => m !== undefined);
}

function readPattern(id: string, json: string, table: string | undefined, path: string, differences: Difference[]): Pattern {
  const f = new Fields(parseJson(json, `${path}.json`), `${path}.json`);
  const example = f.object('example');
  const edge = (op: Fields, key: 'pre' | 'suf'): FormOp['pre'] => {
    const e = op.object(key);
    return { ...e.unknown(['strip', 'add']), strip: e.text('strip', '').normalize('NFC'), add: e.text('add', '').normalize('NFC') };
  };
  const pattern: Pattern = {
    ...f.unknown([...PATTERN_KEYS, 'id', 'members']),
    id,
    name: f.text('name', id),
    example: {
      ...example.unknown(['base', 'forms']),
      base: example.text('base').normalize('NFC'),
      forms: example.texts('forms').map((form) => form.normalize('NFC')),
    },
    ops: f.objects('ops').map((op) => ({
      ...op.unknown(['pre', 'suf', 'label']), pre: edge(op, 'pre'), suf: edge(op, 'suf'), ...op.optionalText('label'),
    })),
    members: [],
    enabled: f.bool('enabled', true),
  };
  if (table !== undefined) {
    pattern.members = readMembers(table, `${path}.tsv`, (a, b) => {
      const sides = inFixedOrder([{ answer: memberAnswer(pattern, a) }, { answer: memberAnswer(pattern, b) }]);
      differences.push({ kind: 'member', pattern: id, word: a.word, sides });
    });
  }
  return pattern;
}

function readDifference(f: Fields): Difference {
  const kind = f.text('kind');
  const word = (): string => f.text('word').normalize('NFC');
  const sides = <T>(read: (side: Fields) => T): [DifferenceSide<T>, DifferenceSide<T>] => {
    const both = f.objects('sides').map((side): DifferenceSide<T> => {
      const answer = read(side);
      return { ...side.unknown(['from', 'answer']), ...side.optionalText('from'), ...(answer !== undefined && { answer }) };
    });
    return both.length === 2 ? [both[0]!, both[1]!] : f.fail('sides', 'a list of two');
  };
  const more = { ...f.unknown(DIFFERENCE_KEYS), ...(f.bool('settled', false) && { settled: true as const }) };
  switch (kind) {
    case 'word':
      return { ...more, kind, word: word(), sides: sides((side) => readAnswer(side.object('answer'), word())) };
    case 'member':
      return {
        ...more, kind, pattern: f.text('pattern'), word: word(),
        sides: sides((side) => {
          const answer = side.object('answer');
          return { verdict: answer.oneOf('verdict', ['yes', 'no']), forms: answer.texts('forms').map((form) => form.normalize('NFC')) };
        }),
      };
    case 'setting':
      return { ...more, kind, path: f.text('path'), sides: sides<unknown>((side) => side.raw['answer']) };
    case 'source':
      return { ...more, kind, id: f.text('id'), renamed: f.text('renamed') };
    default:
      // A kind that a newer version added. It is carried along like any other key this one does not know.
      return f.unknown([]) as unknown as Difference;
  }
}

function readAnswer(f: Fields, word: string): Decision {
  const { fix, by, at, note } = { ...f.optionalText('fix'), ...f.optionalText('by'), ...f.optionalText('at'), ...f.optionalText('note') };
  return {
    ...f.unknown([...ANSWER_KEYS, 'word']),
    word,
    verdict: f.oneOf('verdict', ['yes', 'no', 'later']),
    ...(f.bool('noSuggest', false) && { noSuggest: true as const }),
    ...(fix !== undefined && { fix: fix.normalize('NFC') }),
    ...(by !== undefined && { by }),
    ...(at !== undefined && { at }),
    ...(note !== undefined && { note }),
  };
}

function readVersion(raw: Record<string, unknown>): Project['version'] {
  if (raw['format'] !== FORMAT) throw new ProjectError('not-a-project', 'this is not a Spellseed project.', MAIN);
  const version = raw['version'];
  const major = typeof version === 'string' ? /^(\d+)\.\d+$/.exec(version)?.[1] : undefined;
  if (major === undefined) throw new ProjectError('bad-value', '"version" has to look like "1.0".', MAIN);
  if (Number(major) > 1) {
    throw new ProjectError('newer-version', `this project needs a newer Spellseed (its format is ${version as string}). Please update.`, MAIN);
  }
  if (major !== '1') throw new ProjectError('bad-value', `there is no project format ${version as string}.`, MAIN);
  // A later 1.x is kept as it is, so that saving does not claim the file is older than it is.
  return version as Project['version'];
}

/**
 * Takes the files of a project folder by path. Anything that is not part of a project is ignored.
 * Throws a ProjectError that names the file and line when something cannot be read.
 */
export function projectFromFiles(files: ReadonlyMap<string, string>): Project {
  const main = files.get(MAIN);
  if (main === undefined) throw new ProjectError('not-a-project', `There is no ${MAIN} here, so this is not a Spellseed project.`);
  const raw = parseJson(main, MAIN);
  const version = readVersion(raw);
  const f = new Fields(raw, MAIN);
  if (!isObject(raw['language'])) f.fail('language', 'an object');

  const sources = f.objects('sources').map((source) => readSource(source, files));
  checkIds('source', sources);

  /** Two answers in one table, from a merge by lines. */
  const twins: Difference[] = [];
  const patterns: Pattern[] = [];
  for (const [path, json] of files) {
    const name = /^patterns\/([^/]+)\.json$/.exec(path)?.[1];
    if (name === undefined) continue;
    const id = idFromFileName(name);
    if (id === null) throw new ProjectError('bad-id', 'this file name does not stand for a pattern.', path);
    patterns.push(readPattern(id, json, files.get(`patterns/${name}.tsv`), `patterns/${name}`, twins));
  }

  const words = files.get(WORDS);
  const counts = files.get(COUNTS);
  const differences = files.get(DIFFERENCES);
  const report = files.get(REPORT);
  const project: Project = {
    ...f.unknown([...ROOT_KEYS, ...ELSEWHERE]),
    format: FORMAT,
    version,
    language: readLanguage(f.object('language')),
    info: readInfo(f.object('info')),
    clean: readClean(f.object('clean')),
    review: readReview(f.object('review')),
    sources,
    decisions: words === undefined ? new Map() : readDecisions(words, twins),
    patterns: patterns.sort((a, b) => compareWords(a.id, b.id)),
  };
  if (counts !== undefined) project.sharedCounts = readCounts(counts);
  const asked = differences === undefined ? undefined : new Fields(parseJson(differences, DIFFERENCES), DIFFERENCES);
  const known = asked?.objects('differences').map(readDifference) ?? [];
  const more = asked?.unknown(['differences']) ?? {};
  if (Object.keys(more).length > 0) project.differencesMore = more;
  const all = new Map([...known, ...twins].map((difference) => [differenceKey(difference), difference]));
  if (all.size > 0) project.differences = [...all].sort(([a], [b]) => compareWords(a, b)).map(([, difference]) => difference);
  if (report !== undefined) project.report = reportFromJson(report, REPORT);
  return project;
}

/* ---------- one file ---------- */

/** The project folder as one zip, by convention called something.spellseed. */
export function packProject(project: Project, options: ProjectFilesOptions = {}): Uint8Array {
  return writeZip(projectToFiles(project, options));
}

export function unpackProject(bytes: Uint8Array, limits: ReadZipOptions = {}): Project {
  const packed = readZip(bytes, limits);
  // Zipping a folder by hand, or downloading one from a git host, puts everything one level down.
  let root = '';
  if (!packed.has(MAIN)) {
    const nested = [...packed.keys()].filter((path) => path.endsWith(`/${MAIN}`) && path.split('/').length === 2);
    if (nested.length === 1) root = nested[0]!.slice(0, -MAIN.length);
  }
  const files = new Map<string, string>();
  for (const [path, content] of packed) {
    if (!path.startsWith(root) || !isProjectPath(path.slice(root.length))) continue;
    try {
      files.set(path.slice(root.length), new TextDecoder('utf-8', { fatal: true }).decode(content));
    } catch {
      throw new ProjectError('bad-value', 'this file is not UTF-8 text.', path);
    }
  }
  if (files.size === 0) throw new ZipError('not-a-zip', 'This zip file holds no Spellseed project.');
  return projectFromFiles(files);
}
