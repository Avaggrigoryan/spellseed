import type { Project } from '@spellseed/core';
import { applyChange, type ProjectChange } from './change.ts';

/** What the list of projects shows without opening them. */
export interface ProjectSummary {
  id: string;
  title: string;
  language: { tag: string; name: string; direction: 'ltr' | 'rtl' };
  /** The ready project in the invented language. */
  example: boolean;
  texts: number;
  words: number;
  /** Milliseconds since 1970. */
  changedAt: number;
}

export interface StoredProject {
  summary: ProjectSummary;
  project: Project;
}

export interface ProjectStorage {
  /** False when everything is gone with the page. */
  readonly lasting: boolean;
  /** Most recently changed first. */
  list(): Promise<ProjectSummary[]>;
  /** null when there is no such project. */
  load(id: string): Promise<StoredProject | null>;
  /** The project as it was last written as a whole, without the changes since. For when `load` fails. */
  loadSnapshot(id: string): Promise<Project | null>;
  /** Stores the whole project. */
  write(summary: ProjectSummary, project: Project): Promise<void>;
  /** Adds one change to a stored project: quick however large the project is. Rejects when there is no such project. */
  append(summary: ProjectSummary, change: ProjectChange): Promise<void>;
  remove(id: string): Promise<void>;
}

const byDate = (a: ProjectSummary, b: ProjectSummary) => b.changedAt - a.changedAt;

const replay = (project: Project, changes: ProjectChange[]) =>
  changes.reduce((state, change) => applyChange(state, change).project, project);

/** For browsers that let pages store nothing, and for tests. */
export function memoryStorage(): ProjectStorage {
  const projects = new Map<string, { summary: ProjectSummary; project: Project; changes: ProjectChange[] }>();
  return {
    lasting: false,
    list: async () => [...projects.values()].map(({ summary }) => summary).sort(byDate),
    load: async (id) => {
      const stored = projects.get(id);
      return stored ? { summary: stored.summary, project: replay(stored.project, stored.changes) } : null;
    },
    loadSnapshot: async (id) => projects.get(id)?.project ?? null,
    write: async (summary, project) => {
      projects.set(summary.id, { summary, project, changes: [] });
    },
    append: async (summary, change) => {
      const stored = projects.get(summary.id);
      if (!stored) throw new Error(`No project ${summary.id}`);
      stored.summary = summary;
      stored.changes.push(change);
    },
    remove: async (id) => {
      projects.delete(id);
    },
  };
}

/*
 * IndexedDB. Three tables:
 *   summaries  id → ProjectSummary
 *   snapshots  id → Project
 *   changes    number → { id, change }, in the order they were made, index "id"
 * A project is its snapshot with the changes replayed on top. So answering a question about one word
 * writes a few bytes, not the whole project, and is on the disk before the next one is asked.
 */
const VERSION = 1;

function settled(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = transaction.onabort = () =>
      reject(transaction.error ?? new DOMException('The browser stopped saving.', 'AbortError'));
  });
}

function result<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function openDatabase(name: string): Promise<IDBDatabase> {
  const request = indexedDB.open(name, VERSION);
  request.onupgradeneeded = () => {
    const database = request.result;
    database.createObjectStore('summaries', { keyPath: 'id' });
    database.createObjectStore('snapshots');
    database.createObjectStore('changes', { autoIncrement: true }).createIndex('id', 'id');
  };
  return result(request);
}

/** The browser's own database. Falls back to memory where pages may not store anything. */
export async function browserStorage(name = 'spellseed'): Promise<ProjectStorage> {
  let open: Promise<IDBDatabase> | null = null;
  /** Browsers close a database when somebody clears the storage of the page. Then the next call opens it again. */
  const connect = () => {
    open ??= openDatabase(name).then(
      (database) => {
        const forget = () => (open = null);
        database.onclose = forget;
        // Another tab with a newer version of the app wants to change the tables: do not stand in its way.
        database.onversionchange = () => {
          database.close();
          forget();
        };
        return database;
      },
      (error: unknown) => {
        open = null;
        throw error;
      },
    );
    return open;
  };
  try {
    await connect();
  } catch {
    return memoryStorage();
  }

  const dropChanges = (transaction: IDBTransaction, id: string) => {
    const changes = transaction.objectStore('changes');
    changes.index('id').openKeyCursor(IDBKeyRange.only(id)).onsuccess = (event) => {
      const cursor = (event.target as IDBRequest<IDBCursor | null>).result;
      if (!cursor) return;
      changes.delete(cursor.primaryKey);
      cursor.continue();
    };
  };

  return {
    lasting: true,
    async list() {
      const summaries = (await connect()).transaction('summaries').objectStore('summaries');
      return ((await result(summaries.getAll())) as ProjectSummary[]).sort(byDate);
    },
    async load(id) {
      const transaction = (await connect()).transaction(['summaries', 'snapshots', 'changes']);
      const [summary, project, changes] = await Promise.all([
        result<ProjectSummary | undefined>(transaction.objectStore('summaries').get(id)),
        result<Project | undefined>(transaction.objectStore('snapshots').get(id)),
        result<{ change: ProjectChange }[]>(transaction.objectStore('changes').index('id').getAll(id)),
      ]);
      if (!summary || !project) return null;
      return { summary, project: replay(project, changes.map(({ change }) => change)) };
    },
    async loadSnapshot(id) {
      const snapshots = (await connect()).transaction('snapshots').objectStore('snapshots');
      return (await result<Project | undefined>(snapshots.get(id))) ?? null;
    },
    async write(summary, project) {
      const transaction = (await connect()).transaction(['summaries', 'snapshots', 'changes'], 'readwrite');
      transaction.objectStore('summaries').put(summary);
      transaction.objectStore('snapshots').put(project, summary.id);
      dropChanges(transaction, summary.id);
      await settled(transaction);
    },
    async append(summary, change) {
      const transaction = (await connect()).transaction(['summaries', 'snapshots', 'changes'], 'readwrite');
      if ((await result(transaction.objectStore('snapshots').getKey(summary.id))) === undefined) throw new Error(`No project ${summary.id}`);
      transaction.objectStore('summaries').put(summary);
      transaction.objectStore('changes').add({ id: summary.id, change });
      await settled(transaction);
    },
    async remove(id) {
      const transaction = (await connect()).transaction(['summaries', 'snapshots', 'changes'], 'readwrite');
      transaction.objectStore('summaries').delete(id);
      transaction.objectStore('snapshots').delete(id);
      dropChanges(transaction, id);
      await settled(transaction);
    },
  };
}
