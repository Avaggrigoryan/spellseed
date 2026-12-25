import { batch, signal } from '@preact/signals';
import { addSources, LIMITS, type EncodingPreview, type Project, type Source } from '@spellseed/core';
import { t } from '../../../i18n/index.ts';
import { store, worker } from '../../../state/index.ts';
import { announce, toast } from '../../../ui/index.ts';
import type { ReadProblem, ReadText } from '../../../worker/reading.ts';

export interface FileProblem {
  file: File;
  problem: ReadProblem | 'unreadable' | 'failed';
  /** What the program said, for the one case nobody has foreseen. */
  detail?: string;
}

/** What happened to a file and what to do about it. */
export function problemText(problem: FileProblem['problem'], detail?: string): string {
  if (problem === 'failed') return t('common.unexpected', { reason: detail ?? '' });
  return t(`texts.problem_${problem}`);
}

export interface EncodingQuestion {
  file: File;
  bytes: Uint8Array;
  previews: EncodingPreview[];
}

/** What becomes of the files somebody adds. Lives longer than the screen, so that one can look at another place meanwhile. */
class Intake {
  readonly project: string;
  readonly work = signal<{ files: number; share: number } | null>(null);
  readonly problems = signal<FileProblem[]>([]);
  /** Files in an old encoding. Somebody has to say which preview is right. */
  readonly questions = signal<EncodingQuestion[]>([]);
  /** Titles of texts that were there before. */
  readonly already = signal<string[]>([]);
  /** Ids of the texts added last. */
  readonly fresh = signal<ReadonlySet<string>>(new Set());
  /** Texts that look like a list of words. */
  readonly lists = signal<string[]>([]);
  /** Texts in which characters are lost. */
  readonly damaged = signal<{ title: string; count: number }[]>([]);

  #queue: File[] = [];
  #total = 0;
  #abort = new AbortController();

  constructor(project: string) {
    this.project = project;
  }

  /** Reads files one after the other. What can be read is added at the end, as one step. */
  async take(files: readonly File[]): Promise<void> {
    this.#queue.push(...files);
    this.#total += files.reduce((sum, file) => sum + file.size, 0);
    if (this.work.value) {
      this.work.value = { ...this.work.value, files: this.work.value.files + files.length };
      return;
    }
    batch(() => {
      this.problems.value = [];
      this.already.value = [];
      this.lists.value = [];
      this.damaged.value = [];
      this.work.value = { files: files.length, share: 0 };
    });
    this.#abort = new AbortController();
    const { signal: stop } = this.#abort;
    const found: ReadText[] = [];
    const questions: EncodingQuestion[] = [];
    let done = 0;
    while (this.#queue.length > 0) {
      const file = this.#queue.shift()!;
      const answer = await this.#read(file, stop);
      if (stop.aborted) return this.#stopped();
      if ('source' in answer) found.push(answer);
      else if ('previews' in answer) questions.push(answer);
      else this.problems.value = [...this.problems.value, answer];
      done += file.size;
      this.work.value = { files: this.work.value!.files, share: this.#total > 0 ? done / this.#total : 0 };
      // Files can come while others are being added, so the queue is looked at again afterwards.
      if (this.#queue.length === 0) await this.add(found.splice(0));
    }
    this.#total = 0;
    batch(() => {
      this.questions.value = [...this.questions.value, ...questions];
      this.work.value = null;
    });
  }

  #stopped(): void {
    this.#queue = [];
    this.#total = 0;
    batch(() => {
      this.problems.value = [];
      this.work.value = null;
    });
    announce(t('texts.stopped'));
  }

  cancel(): void {
    this.#abort.abort();
  }

  async #read(file: File, stop: AbortSignal): Promise<ReadText | EncodingQuestion | FileProblem> {
    if (file.size > LIMITS.fileBytes) return { file, problem: 'too-large' };
    let bytes: Uint8Array;
    try {
      bytes = new Uint8Array(await file.arrayBuffer());
    } catch {
      return { file, problem: 'unreadable' };
    }
    return this.#decode(file, bytes, { stop });
  }

  async #decode(file: File, bytes: Uint8Array, { encoding, stop }: { encoding?: string; stop?: AbortSignal }): Promise<ReadText | EncodingQuestion | FileProblem> {
    try {
      const answer = await worker.call('readText', { name: file.name, bytes, encoding }, stop && { signal: stop });
      if ('problem' in answer) return { file, problem: answer.problem };
      return 'previews' in answer ? { file, bytes, previews: answer.previews } : answer;
    } catch (error) {
      return { file, problem: 'failed', detail: error instanceof Error ? error.message : String(error) };
    }
  }

  /** Somebody has recognised the right preview of the first question, and perhaps says it holds for the others too. */
  async choose(encoding: string, forAll: boolean): Promise<void> {
    const asked = this.questions.value.filter((_, index) => index === 0 || forAll);
    // Answered from now on, so that the same file is not read twice.
    this.questions.value = this.questions.value.filter((question) => !asked.includes(question));
    const found: ReadText[] = [];
    const problems: FileProblem[] = [];
    for (const { file, bytes } of asked) {
      const answer = await this.#decode(file, bytes, { encoding });
      if ('source' in answer) found.push(answer);
      else if ('problem' in answer) problems.push(answer);
    }
    this.problems.value = [...this.problems.value, ...problems];
    await this.add(found);
  }

  /** Nobody recognised the text: it stays out. */
  skip(): void {
    this.questions.value = this.questions.value.slice(1);
  }

  async add(found: readonly ReadText[]): Promise<void> {
    const project = this.#open();
    if (!project) return;
    const news = compare(project, found);
    const sharedCounts = areCounted(project, news) ? await worker.call('sharedCountsWith', { added: news.added }) : undefined;
    // Worked out for a project that has moved on meanwhile. Rare, and quick to do again.
    if (store.project.peek() !== project) return this.add(found);
    this.#put(found, news, sharedCounts);
  }

  /** What somebody typed or pasted is nowhere else. So it comes in at once, without the worker, which may be busy. */
  paste(source: Source): void {
    const project = this.#open();
    if (!project) return;
    const found = [{ source, damaged: 0, looksLikeList: false }];
    const news = compare(project, found);
    this.#put(found, news, areCounted(project, news) ? addSources(project, news.added).sharedCounts : undefined);
  }

  /** The project, if it is still open. */
  #open(): Project | null {
    return store.summary.peek()?.id === this.project ? store.project.peek() : null;
  }

  #put(found: readonly ReadText[], { sources, added, already, returned }: News, sharedCounts: Project['sharedCounts']): void {
    batch(() => {
      this.already.value = [...this.already.value, ...already];
      this.damaged.value = [
        ...this.damaged.value,
        ...found.flatMap(({ source, damaged }) => (damaged > 0 ? [{ title: source.title, count: damaged }] : [])),
      ];
      this.lists.value = [
        ...this.lists.value,
        ...found.flatMap(({ source, looksLikeList }) => (looksLikeList && added.includes(source) ? [source.id] : [])),
      ];
      if (added.length + returned === 0) return;
      this.fresh.value = new Set(found.map(({ source }) => source.id));
      const set = { sources, ...(sharedCounts && { sharedCounts }) };
      store.edit({ set }, { key: 'texts.stepAdd', values: { count: added.length + returned } });
    });
    if (returned > 0) toast(t('texts.returned', { count: returned }));
    if (added.length > 0) toast(t('texts.added', { count: added.length }));
  }
}

/** What texts bring to a project. */
interface News {
  /** All of them as they are afterwards. */
  sources: Source[];
  added: Source[];
  /** Titles of those that were there before. */
  already: string[];
  /** How many of those that the project came without are here now. */
  returned: number;
}

function compare(project: Project, found: readonly ReadText[]): News {
  const news: News = { sources: [...project.sources], added: [], already: [], returned: 0 };
  const { sources, added, already } = news;
  for (const { source } of found) {
    const index = sources.findIndex(({ id }) => id === source.id);
    const known = sources[index];
    if (!known) {
      sources.push(source);
      added.push(source);
    } else if (known.text === undefined) {
      sources[index] = { ...known, text: source.text!, words: source.words };
      news.returned++;
    } else already.push(known.title);
  }
  return news;
}

/** Whether the words of new texts have to go into the counts that came with the project instead of some of its texts. */
const areCounted = ({ sharedCounts, sources }: Project, { added }: News): boolean =>
  added.length > 0 && sharedCounts !== undefined && sources.some(({ text }) => text === undefined);

let current: Intake | undefined;

/** The one that belongs to the open project. */
export function intake(): Intake {
  const { id } = store.summary.value!;
  if (current?.project !== id) {
    current?.cancel();
    current = new Intake(id);
  }
  return current;
}
