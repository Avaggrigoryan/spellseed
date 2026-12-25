import { batch, computed, signal } from '@preact/signals';
import { FIXES, LIMITS, type DictionaryPackage, type FixCode, type FoundDictionary, type NamedFile } from '@spellseed/core';
import { t } from '../../i18n/index.ts';
import { download } from '../../state/files.ts';
import { worker } from '../../state/index.ts';
import { announce, toast } from '../../ui/index.ts';
import type { CallOptions } from '../../worker/client.ts';
import type { Calls, CallArg, CallResult } from '../../worker/calls.ts';
import type { AboutDictionary } from '../../worker/calls/repair.ts';
import type { Changes, FreshText, OpenedFiles } from '../../worker/dictionary.ts';
import { WorkerError } from '../../worker/protocol.ts';

/** The dictionary under repair. Kept outside the screen, so that a look at another page loses nothing. */
export interface Opened {
  pkg: DictionaryPackage;
  found: FoundDictionary;
  files: OpenedFiles;
}

export type Half = 'aff' | 'dic';

const NO_CHANGES: Changes = { fixes: [], add: [], remove: [] };

let nextId = 1;

export const opened = signal<Opened | null>(null);
/** Read, and it holds several dictionaries: somebody has to say which. */
export const choice = signal<DictionaryPackage | null>(null);
/** Half of a dictionary. The other half may come with the next files. */
export const waiting = signal<NamedFile[]>([]);
export const isReading = signal(false);
export const openProblem = signal<string | null>(null);
/** Said by the user; before that the dictionary itself says it. */
export const tag = signal<string | undefined>(undefined);
export const freshText = signal<(FreshText & { file?: string }) | null>(null);

/** Unknown words that somebody does not want in the dictionary. They only leave the list on the screen. */
export const leftOut = signal<ReadonlySet<string>>(new Set());

const steps = signal<Changes[]>([NO_CHANGES]);
/** What the files on the person's disk contain, half by half. An archive always has both. */
const saved = signal<Record<Half, Changes>>({ aff: NO_CHANGES, dic: NO_CHANGES });

export const changes = computed(() => steps.value.at(-1)!);
export const canUndo = computed(() => steps.value.length > 1);
export const isUnsaved = computed(() => Object.values(saved.value).some((written) => !isSame(written, changes.value)));

const isSame = (a: Changes, b: Changes) => JSON.stringify(a) === JSON.stringify(b);

/* ---------- opening ---------- */

const nameEnding = (name: string) => /\.(aff|dic)$/i.exec(name)?.[1]!.toLowerCase();

export async function openFiles(files: readonly File[]): Promise<void> {
  batch(() => {
    isReading.value = true;
    openProblem.value = null;
  });
  try {
    if (files.some(({ size }) => size > LIMITS.fileBytes * 2)) throw new WorkerError({ name: 'DictionaryError', message: '', code: 'too-large' });
    const given = await Promise.all(files.map(async (file): Promise<NamedFile> => ({ name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) })));
    // A second .aff takes the place of the first.
    const kept = waiting.value.filter(({ name }) => !given.some((other) => nameEnding(other.name) === nameEnding(name)));
    const all = [...given, ...kept];
    try {
      const pkg = await worker.call('readDictionary', { files: all });
      waiting.value = [];
      if (pkg.dictionaries.length > 1) choice.value = pkg;
      else await take(pkg, pkg.dictionaries[0]!);
    } catch (error) {
      const code = error instanceof WorkerError ? error.code : undefined;
      waiting.value = code === 'no-word-file' || code === 'no-affix-file' ? all.filter(({ name }) => nameEnding(name)) : [];
      throw error;
    }
  } catch (error) {
    openProblem.value = problemText(error);
  } finally {
    isReading.value = false;
  }
}

/** Opens one dictionary of a package. Rejects when Hunspell's format cannot be recognised in it. */
export async function take(pkg: DictionaryPackage, found: FoundDictionary): Promise<void> {
  const files: OpenedFiles = { id: nextId++, aff: pkg.files.get(found.aff)!, dic: pkg.files.get(found.dic)! };
  await askAbout('dictionaryFacts', { dictionary: files.id, changes: NO_CHANGES, tag: found.tag }, {}, files);
  batch(() => {
    opened.value = { pkg, found, files };
    choice.value = null;
    openProblem.value = null;
    tag.value = found.tag;
    leftOut.value = new Set();
    steps.value = [NO_CHANGES];
    saved.value = { aff: NO_CHANGES, dic: NO_CHANGES };
  });
}

export async function choose(found: FoundDictionary): Promise<void> {
  try {
    await take(choice.value!, found);
  } catch (error) {
    openProblem.value = problemText(error);
  }
}

export function closeDictionary(): void {
  batch(() => {
    opened.value = null;
    choice.value = null;
    openProblem.value = null;
    steps.value = [NO_CHANGES];
    saved.value = { aff: NO_CHANGES, dic: NO_CHANGES };
  });
}

/** Says what is the matter with a file and what to do. */
export function problemText(error: unknown): string {
  const code = error instanceof WorkerError ? error.code : undefined;
  switch (code) {
    case 'no-dictionary':
    case 'no-word-file':
    case 'no-affix-file':
    case 'unknown-encoding':
    case 'too-large':
    case 'damaged':
    case 'unsupported':
    case 'no-free-flag':
      return t(`repair.problem_${code.replaceAll('-', '_') as 'damaged'}`);
    case 'not-a-zip':
    case 'unsafe-name':
      return t('repair.problem_damaged');
    case 'too-big':
    case 'too-many-files':
      return t('repair.problem_too_large');
    default:
      return t('common.unexpected', { reason: error instanceof Error ? error.message : String(error) });
  }
}

/* ---------- asking the worker ---------- */

/** Calls about the open dictionary. They are answered from what the worker keeps. */
type AboutCall = { [Name in keyof Calls]: CallArg<Name> extends AboutDictionary ? Name : never }[keyof Calls];

/** The worker may have been replaced since the last call. Then it gets the files and the text once more. */
export async function askAbout<Name extends AboutCall>(name: Name, about: CallArg<Name>, options: CallOptions = {}, files = opened.peek()!.files): Promise<CallResult<Name>> {
  const call = worker.call.bind(worker) as (name: string, arg: unknown, options?: CallOptions) => Promise<CallResult<Name>>;
  for (let tries = 0; ; tries++) {
    try {
      return await call(name, about, options);
    } catch (error) {
      if (!(error instanceof WorkerError && error.code === 'not-kept') || tries === 2) throw error;
      const text = freshText.peek();
      if (error.path === 'dictionary') await worker.call('keepDictionary', files);
      else if (text) await worker.call('keepText', { id: text.id, text: text.text });
    }
  }
}

/** What every call about the open dictionary begins with. null while none is open. */
export function about(): AboutDictionary | null {
  return opened.value && { dictionary: opened.value.files.id, changes: changes.value, tag: tag.value };
}

/* ---------- changing ---------- */

function change(next: Partial<Changes>): void {
  const all = { ...changes.value, ...next };
  if (!isSame(all, changes.value)) steps.value = [...steps.value, all];
}

export function putRight(codes: readonly FixCode[]): void {
  change({ fixes: FIXES.filter((code) => codes.includes(code) || changes.value.fixes.includes(code)) });
}

/** Somebody recognised the words in this encoding. The files stay as they are; one line more says how to read them. */
export function nameEncoding(encoding: string): void {
  change({ encoding });
}

export function takeBackFix(code: FixCode): void {
  const { encoding, ...rest } = changes.value;
  const fixes = rest.fixes.filter((other) => other !== code);
  const next = code === 'no-encoding' || encoding === undefined ? { ...rest, fixes } : { ...rest, encoding, fixes };
  if (!isSame(next, changes.value)) steps.value = [...steps.value, next];
}

const without = (words: readonly string[], word: string) => words.filter((other) => other !== word);

export function addWord(word: string): void {
  const { add, remove } = changes.value;
  change({ add: [...without(add, word), word], remove: without(remove, word) });
}

export function removeWord(word: string): void {
  const { add, remove } = changes.value;
  change({ add: without(add, word), remove: [...without(remove, word), word] });
}

export function forgetWord(word: string): void {
  const { add, remove } = changes.value;
  change({ add: without(add, word), remove: without(remove, word) });
}

export function undo(): void {
  if (!canUndo.value) return;
  steps.value = steps.value.slice(0, -1);
  announce(t('repair.undone'));
}

export function setText(text: string, file?: string): void {
  freshText.value = /\p{L}/u.test(text) ? { id: nextId++, text, ...(file !== undefined && { file }) } : null;
}

/* ---------- saving ---------- */

const MIME = { files: 'application/octet-stream', zip: 'application/zip', oxt: 'application/vnd.openofficeorg.extension', xpi: 'application/x-xpinstall' };

/** Writes an archive, or one of two loose files. `covers`: the halves of the dictionary that are up to date on the disk afterwards. */
export async function save(covers: readonly Half[], only?: Half): Promise<void> {
  const { pkg, found } = opened.value!;
  const now = changes.value;
  try {
    const files = await askAbout('writeDictionary', { ...about()!, pkg, found });
    const wanted = only ? files.filter(({ name }) => name === found[only]) : files;
    for (const { name, bytes } of wanted) download(name, bytes, MIME[pkg.kind]);
    saved.value = { ...saved.value, ...Object.fromEntries(covers.map((half) => [half, now])) };
    toast(t('shell.savedFile', { file: wanted[0]!.name }));
  } catch (error) {
    toast(problemText(error));
  }
}
