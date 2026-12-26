import { batch, computed, signal, type ReadonlySignal } from '@preact/signals';
import type { Decision, Project, ReportCard } from '@spellseed/core';
import type { Key, Value } from '../i18n/index.ts';
import type { WorkerClient } from '../worker/client.ts';
import { applyChange, type ProjectChange } from './change.ts';
import type { ProjectStorage, ProjectSummary, StoredProject } from './storage.ts';

/** What a step is called in "Undone: …". A key, because the language may change in between. */
export interface ChangeLabel {
  key: Key;
  values?: Record<string, Value>;
}

/** What the workspace shows instead of, or with, a project. */
export type Status = 'closed' | 'opening' | 'open' | 'missing' | 'elsewhere' | 'damaged';

export type SaveState = { state: 'saved' | 'saving' } | { state: 'failed'; reason: string };

/** A project whose latest state only exists in this page, because the browser would not store it. */
export interface Unsaved {
  summary: ProjectSummary;
  project: Project;
  reason: string;
}

interface Step {
  label: ChangeLabel;
  /** Takes the step back. */
  inverse: ProjectChange;
  change: ProjectChange;
}

/** More steps than anybody walks back, few enough to forget about their size. */
const MAX_STEPS = 500;
/** After this many changes the project is written as a whole, so that opening it stays quick. */
const CHANGES_PER_SNAPSHOT = 400;

/** Tells other tabs apart, so that only one of them writes to a project. */
export interface Claims {
  /** Takes the project from whoever has it; `onLost` runs when somebody takes it from us. */
  claim(id: string, onLost: () => void): void;
  release(): void;
}

export interface StoreOptions {
  storage: ProjectStorage;
  worker: Pick<WorkerClient, 'open' | 'change' | 'close'>;
  claims: Claims;
  /** Fetches what should be there before a project is shown. Must not fail. */
  prepare?: (project: Project) => Promise<unknown>;
  now: () => number;
  newId: () => string;
}

const reasonOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** Whether a stored project has all its parts. What is in them is for `validateProject`. */
function isWhole({ language, info, sources, decisions, patterns }: Project): boolean {
  return (
    typeof language?.tag === 'string' && typeof info?.title === 'string' && Array.isArray(sources) && Array.isArray(patterns) && decisions instanceof Map
  );
}

/**
 * The open project and everything that happens to it.
 *
 * Read `project` and the other signals in components, and change the project with `edit` or `decide` only:
 * that keeps the worker, the storage and undo in step. A project object is never changed in place.
 */
export class ProjectStore {
  readonly #options: StoreOptions;
  readonly #project = signal<Project | null>(null);
  readonly #summary = signal<ProjectSummary | null>(null);
  readonly #status = signal<Status>('closed');
  readonly #saveState = signal<SaveState>({ state: 'saved' });
  readonly #list = signal<ProjectSummary[] | null>(null);
  readonly #listProblem = signal<string | null>(null);
  readonly #unsaved = signal<ReadonlyMap<string, Unsaved>>(new Map());
  readonly #done = signal<Step[]>([]);
  readonly #undone = signal<Step[]>([]);

  /** The open project, or null. */
  readonly project: ReadonlySignal<Project | null> = this.#project;
  readonly summary: ReadonlySignal<ProjectSummary | null> = this.#summary;
  readonly status: ReadonlySignal<Status> = this.#status;
  readonly saveState: ReadonlySignal<SaveState> = this.#saveState;
  /** All projects on this device, the last changed first. null until they have been read. */
  readonly list: ReadonlySignal<ProjectSummary[] | null> = this.#list;
  /** Why the list of projects could not be read, or null. */
  readonly listProblem: ReadonlySignal<string | null> = this.#listProblem;
  /** Projects that would be gone with the page, by id. They stay open for saving as a file, also after leaving them. */
  readonly unsaved: ReadonlySignal<ReadonlyMap<string, Unsaved>> = this.#unsaved;
  /** What closing the page now would destroy. */
  readonly wouldLose = computed(
    () =>
      this.#unsaved.value.size > 0 ||
      this.#saveState.value.state === 'saving' ||
      (!this.lasting && (this.canUndo.value !== null || Boolean(this.#list.value?.some(({ example }) => !example)))),
  );
  /** Name of the step that undo would take back, or null. */
  readonly canUndo = computed(() => this.#done.value.at(-1)?.label ?? null);
  readonly canRedo = computed(() => this.#undone.value.at(-1)?.label ?? null);

  /** Counts openings and closings, so that a slow one notices that it is no longer wanted. */
  #turn = 0;
  #saves = Promise.resolve();
  #sinceSnapshot = 0;
  /** By id, the date of what this page last read from the storage or wrote there. */
  readonly #storedAt = new Map<string, number>();

  constructor(options: StoreOptions) {
    this.#options = options;
  }

  /** Whether projects survive closing the page. */
  get lasting(): boolean {
    return this.#options.storage.lasting;
  }

  async refreshList(): Promise<void> {
    await this.#saves;
    let stored: ProjectSummary[] = [];
    let problem: string | null = null;
    try {
      stored = await this.#options.storage.list();
    } catch (error) {
      problem = reasonOf(error);
    }
    const unsaved = [...this.#unsaved.value.values()].map(({ summary }) => summary);
    batch(() => {
      this.#listProblem.value = problem;
      this.#list.value = [...unsaved, ...stored.filter(({ id }) => !this.#unsaved.value.has(id))].sort((a, b) => b.changedAt - a.changedAt);
    });
  }

  /** Stores a new project and returns its id. Does not open it. When the browser refuses, the project is among `unsaved`. */
  async add(project: Project, { example = false } = {}): Promise<string> {
    const summary = this.#summarize(project, { id: this.#options.newId(), example });
    try {
      await this.#options.storage.write(summary, project);
    } catch (error) {
      this.#keep(summary, project, error);
    }
    await this.refreshList();
    return summary.id;
  }

  /** Opens a stored project. `status` says how it went. */
  async open(id: string): Promise<void> {
    if (this.#summary.value?.id === id && this.#status.value === 'open') return;
    this.close();
    const turn = this.#turn;
    this.#status.value = 'opening';
    this.#options.claims.claim(id, () => this.#lost(id));
    await this.#saves;
    let stored: StoredProject | null = null;
    let isDamaged = false;
    try {
      stored = await this.#options.storage.load(id);
      isDamaged = stored !== null && !isWhole(stored.project);
    } catch {
      isDamaged = true;
    }
    const coming = this.#unsaved.value.get(id) ?? (isDamaged ? null : stored);
    if (coming) await this.#options.prepare?.(coming.project);
    if (turn !== this.#turn) return;
    let unsaved = this.#unsaved.value.get(id);
    // Another window has gone on with what was stored. Its work must not be written over.
    if (unsaved && stored && !isDamaged && stored.summary.changedAt > (this.#storedAt.get(id) ?? 0)) {
      this.#release(id);
      unsaved = undefined;
    }
    const found = unsaved ?? (isDamaged ? null : stored);
    if (!found) {
      this.#options.claims.release();
      this.#status.value = isDamaged ? 'damaged' : 'missing';
      return;
    }
    if (!unsaved) this.#storedAt.set(id, found.summary.changedAt);
    this.#options.worker.open(found.project);
    // Unknown how many changes had to be replayed, so tidy up after a few.
    this.#sinceSnapshot = CHANGES_PER_SNAPSHOT / 2;
    batch(() => {
      this.#summary.value = found.summary;
      this.#project.value = found.project;
      this.#saveState.value = unsaved ? { state: 'failed', reason: unsaved.reason } : { state: 'saved' };
      this.#status.value = 'open';
    });
  }

  close(): void {
    this.#options.claims.release();
    this.#forget('closed');
  }

  async remove(id: string): Promise<void> {
    if (this.#summary.value?.id === id) this.close();
    await this.#saves;
    this.#release(id);
    await this.#options.storage.remove(id);
    await this.refreshList();
  }

  /** Tries once more to store the open project, for when there is room again. */
  async saveAgain(): Promise<void> {
    const project = this.#project.peek();
    const summary = this.#summary.peek();
    if (project && summary) this.#save(summary, project, {});
    await this.#saves;
  }

  /** A damaged project as far as it can still be read, or null. */
  async rescue(id: string): Promise<Project | null> {
    try {
      const project = await this.#options.storage.loadSnapshot(id);
      return project && isWhole(project) ? project : null;
    } catch {
      return null;
    }
  }

  /** Changes the project. The label names the step for undo. */
  edit(change: ProjectChange, label: ChangeLabel): void {
    const inverse = this.#apply(change);
    if (!inverse) return;
    this.#done.value = [...this.#done.value.slice(1 - MAX_STEPS), { label, change, inverse }];
    this.#undone.value = [];
  }

  /** Records decisions about words, all as one step. */
  decide(decisions: Decision[], label: ChangeLabel): void {
    this.edit({ decisions: decisions.map((decision) => [decision.word, decision]) }, label);
  }

  /**
   * Keeps a measurement with the project. It describes the project and is not a step of work, so undo and redo pass
   * over it. When a step makes it untrue it goes, like any report.
   */
  keepReport(report: ReportCard): void {
    this.#apply({ set: { report } });
  }

  /** Whether this step is still one that undo comes to. */
  hasDone(step: ChangeLabel): boolean {
    return this.#done.value.some(({ label }) => label === step);
  }

  /** Takes the last step back and returns its name, or null when there is none. */
  undo(): ChangeLabel | null {
    const step = this.#done.value.at(-1);
    if (!step || !this.#apply(step.inverse)) return null;
    this.#done.value = this.#done.value.slice(0, -1);
    this.#undone.value = [...this.#undone.value, step];
    return step.label;
  }

  redo(): ChangeLabel | null {
    const step = this.#undone.value.at(-1);
    if (!step || !this.#apply(step.change)) return null;
    this.#undone.value = this.#undone.value.slice(0, -1);
    this.#done.value = [...this.#done.value, step];
    return step.label;
  }

  #apply(change: ProjectChange): ProjectChange | null {
    const project = this.#project.peek();
    const summary = this.#summary.peek();
    if (!project || !summary) return null;
    const { project: next, inverse } = applyChange(project, change);
    // The worker first: whoever reacts to the new project asks a worker that already knows it.
    this.#options.worker.change(change);
    const nextSummary = this.#summarize(next, summary);
    batch(() => {
      this.#project.value = next;
      this.#summary.value = nextSummary;
    });
    this.#save(nextSummary, next, change);
    return inverse;
  }

  #save(summary: ProjectSummary, project: Project, change: ProjectChange): void {
    const { storage } = this.#options;
    this.#saveState.value = { state: 'saving' };
    // Texts are large, and storing them twice is no quicker than storing the project once.
    const due = ++this.#sinceSnapshot >= CHANGES_PER_SNAPSHOT || Boolean(change.set?.sources);
    if (due) this.#sinceSnapshot = 0;
    const saving = this.#saves.then(async () => {
      const { id } = summary;
      const isOpen = () => this.#summary.peek()?.id === id;
      try {
        // A project that is not in the storage as it should be, or not at all any more, is written as a whole.
        const isStored = !due && !this.#unsaved.peek().has(id) && (await storage.append(summary, change).then(() => true, () => false));
        if (!isStored) await storage.write(summary, project);
        this.#storedAt.set(id, summary.changedAt);
        this.#release(id);
        if (this.#saves === saving) this.#saveState.value = { state: 'saved' };
      } catch (error) {
        this.#keep(summary, project, error);
        // Once the project is closed, `unsaved` speaks for it.
        if (isOpen()) this.#saveState.value = { state: 'failed', reason: reasonOf(error) };
        else if (this.#saves === saving) this.#saveState.value = { state: 'saved' };
      }
    });
    this.#saves = saving;
  }

  /** Holds on to a project the browser would not store. */
  #keep(summary: ProjectSummary, project: Project, error: unknown): void {
    this.#unsaved.value = new Map(this.#unsaved.peek()).set(summary.id, { summary, project, reason: reasonOf(error) });
  }

  #release(id: string): void {
    if (!this.#unsaved.peek().has(id)) return;
    const rest = new Map(this.#unsaved.peek());
    rest.delete(id);
    this.#unsaved.value = rest;
  }

  /** Another tab opened the same project. It has everything we saved; from now on we would only get in its way. */
  #lost(id: string): void {
    if (this.#summary.value?.id === id || this.#status.value === 'opening') this.#forget('elsewhere');
  }

  #forget(status: Status): void {
    this.#turn++;
    this.#options.worker.close();
    batch(() => {
      this.#project.value = null;
      this.#summary.value = null;
      this.#done.value = [];
      this.#undone.value = [];
      this.#status.value = status;
    });
  }

  #summarize(project: Project, { id, example }: Pick<ProjectSummary, 'id' | 'example'>): ProjectSummary {
    const { language, info, sources } = project;
    return {
      id,
      title: info.title || language.name,
      language: { tag: language.tag, name: language.name, direction: language.direction },
      example,
      texts: sources.length,
      words: sources.reduce((sum, source) => sum + source.words, 0),
      changedAt: this.#options.now(),
    };
  }
}
