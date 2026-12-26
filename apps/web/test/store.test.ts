import type { Project, ReportCard } from '@spellseed/core';
import { describe, expect, it, vi } from 'vitest';
import { memoryStorage, type ProjectStorage } from '../src/state/storage.ts';
import { ProjectStore, type Claims } from '../src/state/store.ts';
import { deferred, no, projectWith, settle, source, yes } from './helpers.ts';

function setUp(storage: ProjectStorage = memoryStorage()) {
  const claimed: { id: string; onLost: () => void }[] = [];
  const claims: Claims = { claim: (id, onLost) => void claimed.push({ id, onLost }), release: vi.fn() };
  const worker = { open: vi.fn(), change: vi.fn(), close: vi.fn() };
  let id = 0;
  let time = 1000;
  const store = new ProjectStore({ storage, worker, claims, now: () => time++, newId: () => `p${++id}` });
  return { store, storage, worker, claims, claimed };
}

const refuseToList = async () => {
  throw new Error('closed');
};

const step = { key: 'shell.mergeStep' } as const;
const word = (text: string) => ({ ...step, values: { file: text } });

describe('opening', () => {
  it('lists projects, the last changed first, and opens one', async () => {
    const { store, worker } = setUp();
    const first = await store.add(projectWith([source('a', 'Gbogbo ènìyàn ni a bí')]));
    await store.add(projectWith([], { info: { ...projectWith().info, title: '' } }), { example: true });
    expect(store.list.value).toMatchObject([
      { id: 'p2', title: 'Yorùbá', example: true, texts: 0, words: 0 },
      { id: 'p1', title: 'Ìwé', example: false, texts: 1, words: 5, language: { tag: 'yo', direction: 'ltr' } },
    ]);
    expect(store.status.value).toBe('closed');
    await store.open(first);
    expect(store.status.value).toBe('open');
    expect(store.project.value!.sources[0]!.text).toBe('Gbogbo ènìyàn ni a bí');
    expect(worker.open).toHaveBeenCalledWith(store.project.value);
  });

  it('shows a project only when it is prepared, unless another one is wanted by then', async () => {
    const storage = memoryStorage();
    const { store: writer, worker, claims } = setUp(storage);
    const [slow, quick] = [await writer.add(projectWith()), await writer.add(projectWith([source('b', 'ilé')]))];
    const gate = deferred();
    const prepare = vi.fn(async (project: Project) => (project.sources.length === 0 ? gate.promise : undefined));
    const store = new ProjectStore({ storage, worker, claims, prepare, now: () => 0, newId: () => '' });
    const first = store.open(slow);
    await vi.waitFor(() => expect(prepare).toHaveBeenCalled());
    expect([store.status.value, store.project.value]).toEqual(['opening', null]);
    await store.open(quick);
    gate.resolve();
    await first;
    expect(store.summary.value!.id).toBe(quick);
  });

  it('prepares a project as well that could not be stored', async () => {
    const storage = memoryStorage();
    storage.write = async () => {
      throw new DOMException('Full.', 'QuotaExceededError');
    };
    const { worker, claims } = setUp(storage);
    const prepare = vi.fn(async (_: Project) => undefined);
    const store = new ProjectStore({ storage, worker, claims, prepare, now: () => 0, newId: () => 'a' });
    const project = projectWith([source('a', 'ilé')]);
    await store.open(await store.add(project));
    expect([store.status.value, store.project.value]).toEqual(['open', project]);
    expect(prepare.mock.calls).toEqual([[project]]);
  });

  it('says when there is no such project', async () => {
    const { store, claims } = setUp();
    await store.open('gone');
    expect(store.status.value).toBe('missing');
    expect(claims.release).toHaveBeenCalled();
  });

  it('shows the project asked for last, however slowly the first one loads', async () => {
    const storage = memoryStorage();
    const { store } = setUp(storage);
    const [slow, quick] = [await store.add(projectWith()), await store.add(projectWith([source('b', 'ilé')]))];
    const gate = deferred();
    const load = storage.load;
    storage.load = async (id) => {
      if (id === slow) await gate.promise;
      return load(id);
    };
    const first = store.open(slow);
    await store.open(quick);
    gate.resolve();
    await first;
    expect(store.summary.value!.id).toBe(quick);
  });

  it('lets go when another window takes the project', async () => {
    const { store, claimed, worker } = setUp();
    const id = await store.add(projectWith());
    await store.open(id);
    claimed.at(-1)!.onLost();
    expect(store.status.value).toBe('elsewhere');
    expect(store.project.value).toBeNull();
    expect(worker.close).toHaveBeenCalled();
    // Nothing may be written any more.
    store.decide([yes('ilé')], step);
    expect(store.canUndo.value).toBeNull();
  });
});

describe('changing', () => {
  async function opened(storage?: ProjectStorage) {
    const all = setUp(storage);
    const id = await all.store.add(projectWith([source('a', 'ọmọ ilé')]));
    await all.store.open(id);
    return { ...all, id };
  }
  const verdicts = (project: Project | null) => Object.fromEntries([...project!.decisions].map(([key, { verdict }]) => [key, verdict]));

  it('undoes and redoes by name', async () => {
    const { store, worker } = await opened();
    store.decide([yes('ọmọ')], word('ọmọ'));
    store.decide([no('ilé'), yes('ọmọ')], word('ilé'));
    expect(verdicts(store.project.value)).toEqual({ ọmọ: 'yes', ilé: 'no' });
    expect(store.canUndo.value).toEqual(word('ilé'));
    expect(store.undo()).toEqual(word('ilé'));
    expect(verdicts(store.project.value)).toEqual({ ọmọ: 'yes' });
    expect(store.undo()).toEqual(word('ọmọ'));
    expect(store.undo()).toBeNull();
    expect(store.redo()).toEqual(word('ọmọ'));
    expect(store.canRedo.value).toEqual(word('ilé'));
    // A new step ends the way forward.
    store.decide([no('ọmọ')], step);
    expect(store.redo()).toBeNull();
    expect(worker.change).toHaveBeenCalledTimes(6);
  });

  it('is all there after closing and opening again', async () => {
    const { store, id } = await opened();
    store.decide([yes('ọmọ')], step);
    store.edit({ set: { info: { ...store.project.value!.info, title: 'Tuntun' } } }, step);
    store.undo();
    store.redo();
    store.decide([no('ilé')], step);
    store.close();
    expect(store.project.value).toBeNull();
    await store.open(id);
    expect(verdicts(store.project.value)).toEqual({ ọmọ: 'yes', ilé: 'no' });
    expect(store.project.value!.info.title).toBe('Tuntun');
    expect(store.summary.value!.title).toBe('Tuntun');
    expect(store.canUndo.value).toBeNull();
  });

  it('says what could not be saved, and saves everything with the next change', async () => {
    const storage = memoryStorage();
    const { store, id } = await opened(storage);
    const { append, write } = storage;
    const refuse = async () => {
      throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
    };
    Object.assign(storage, { append: refuse, write: refuse });
    store.decide([yes('ọmọ')], step);
    expect(store.saveState.value).toEqual({ state: 'saving' });
    await settle();
    expect(store.saveState.value).toEqual({ state: 'failed', reason: 'The quota has been exceeded.' });
    storage.append = append;
    storage.write = vi.fn(write);
    store.decide([no('ilé')], step);
    await settle();
    expect(storage.write).toHaveBeenCalledTimes(1);
    expect(store.saveState.value).toEqual({ state: 'saved' });
    expect(verdicts((await storage.load(id))!.project)).toEqual({ ọmọ: 'yes', ilé: 'no' });
  });

  describe('when the browser refuses to store', () => {
    const refuse = async () => {
      throw new Error('full');
    };

    async function full() {
      const storage = memoryStorage();
      const setup = await opened(storage);
      const { append, write } = storage;
      Object.assign(storage, { append: refuse, write: refuse });
      return { ...setup, storage, recover: () => Object.assign(storage, { append, write }) };
    }

    it('keeps the work when the project is closed, and stores it when it can', async () => {
      const { store, id, storage, recover } = await full();
      store.decide([yes('ọmọ')], step);
      // Left before the storage has answered.
      store.close();
      await settle();
      expect(store.wouldLose.value).toBe(true);
      await store.open(id);
      expect(store.saveState.value).toEqual({ state: 'failed', reason: 'full' });
      expect(verdicts(store.project.value)).toEqual({ ọmọ: 'yes' });
      await store.saveAgain();
      expect(store.saveState.value.state).toBe('failed');
      recover();
      await store.saveAgain();
      expect(store.saveState.value).toEqual({ state: 'saved' });
      expect(store.unsaved.value.size).toBe(0);
      expect(verdicts((await storage.load(id))!.project)).toEqual({ ọmọ: 'yes' });
    });

    it('lets a new project live in the page', async () => {
      const { store } = setUp({ ...memoryStorage(), lasting: true, write: refuse });
      expect(store.wouldLose.value).toBe(false);
      const id = await store.add(projectWith());
      expect(store.list.value).toMatchObject([{ id, title: 'Ìwé' }]);
      expect(store.wouldLose.value).toBe(true);
      await store.open(id);
      expect(store.status.value).toBe('open');
      await store.remove(id);
      expect(store.list.value).toEqual([]);
      expect(store.wouldLose.value).toBe(false);
    });

    it('does not write over what another window did in the meantime', async () => {
      const { store, id, claimed, storage, recover } = await full();
      store.decide([yes('ọmọ')], step);
      await settle();
      claimed.at(-1)!.onLost();
      expect(store.status.value).toBe('elsewhere');
      expect(verdicts(store.unsaved.value.get(id)!.project)).toEqual({ ọmọ: 'yes' });
      recover();
      const { summary, project } = (await storage.load(id))!;
      await storage.write({ ...summary, changedAt: 1e9 }, { ...project, decisions: new Map([['ilé', { word: 'ilé', verdict: 'no' }]]) });
      await store.open(id);
      expect(verdicts(store.project.value)).toEqual({ ilé: 'no' });
      expect(store.unsaved.value.size).toBe(0);
      expect(store.saveState.value).toEqual({ state: 'saved' });
    });
  });

  it('writes the whole project when the storage was emptied behind its back', async () => {
    const { store, id, storage } = await opened();
    await storage.remove(id);
    store.decide([yes('ọmọ')], step);
    await settle();
    expect(store.saveState.value).toEqual({ state: 'saved' });
    expect(verdicts((await storage.load(id))!.project)).toEqual({ ọmọ: 'yes' });
  });

  it('says that a stored project is damaged, and finds what can still be read', async () => {
    const { store, storage } = setUp();
    const id = await store.add(projectWith());
    await storage.append((await storage.load(id))!.summary, { patterns: [null] } as never);
    storage.load = async () => {
      throw new TypeError('damaged');
    };
    await store.open(id);
    expect(store.status.value).toBe('damaged');
    expect((await store.rescue(id))!.info.title).toBe('Ìwé');
    const whole = memoryStorage();
    const other = setUp(whole).store;
    const broken = await other.add({ ...projectWith(), decisions: {} } as never);
    await other.open(broken);
    expect(other.status.value).toBe('damaged');
    expect(await other.rescue(broken)).toBeNull();
  });

  it('says why the list of projects cannot be read', async () => {
    const { store } = setUp({ ...memoryStorage(), list: refuseToList });
    await store.refreshList();
    expect(store.list.value).toEqual([]);
    expect(store.listProblem.value).toBe('closed');
  });

  it('writes single changes, and now and then the whole project', async () => {
    const storage = memoryStorage();
    const { store, id } = await opened(storage);
    const append = vi.spyOn(storage, 'append');
    const write = vi.spyOn(storage, 'write');
    for (let index = 0; index < 250; index++) store.decide([yes(`w${index}`)], step);
    await settle();
    expect(append.mock.calls.length).toBe(249);
    expect(write).toHaveBeenCalledTimes(1);
    expect((await storage.load(id))!.project.decisions.size).toBe(250);
  });

  it('keeps a measurement as long as it is true, and does not count it as a step', async () => {
    const { store, id } = await opened();
    const [first, second] = [{ textWords: 1 }, { textWords: 2 }] as ReportCard[];
    store.decide([yes('ọmọ')], word('ọmọ'));
    store.keepReport(first!);
    expect(store.project.value!.report).toBe(first);
    expect(store.canUndo.value).toEqual(word('ọmọ'));
    store.decide([yes('ilé')], word('ilé'));
    expect(store.project.value!.report).toBeUndefined();
    store.keepReport(second!);
    // Each state gets the report that was made for it, or none.
    store.undo();
    expect(store.project.value!.report).toBe(first);
    expect(store.canRedo.value).toEqual(word('ilé'));
    store.undo();
    expect(store.project.value!.report).toBeUndefined();
    store.redo();
    expect(verdicts(store.project.value)).toEqual({ ọmọ: 'yes' });
    expect(store.project.value!.report).toBeUndefined();
    store.keepReport(first!);
    store.close();
    await store.open(id);
    expect(store.project.value!.report).toEqual(first);
  });

  it('removes a project, also the open one', async () => {
    const { store, id } = await opened();
    store.decide([yes('ọmọ')], step);
    await store.remove(id);
    expect(store.status.value).toBe('closed');
    expect(store.list.value).toEqual([]);
  });
});
