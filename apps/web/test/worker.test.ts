import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WorkerClient, type WorkerLike } from '../src/worker/client.ts';
import { calls, type Context } from '../src/worker/calls.ts';
import { toWire, WorkerError, type Reply, type Request } from '../src/worker/protocol.ts';
import { serve } from '../src/worker/serve.ts';
import { deferred, projectWith, settle, source, yes } from './helpers.ts';

/** Both ends of the conversation in one thread, with everything copied on the way as a real worker would. */
function connect(handlers: Record<string, (context: Context, arg: never) => unknown>) {
  const workers: (WorkerLike & { stopped: boolean })[] = [];
  const client = new WorkerClient(() => {
    const receive = serve(handlers, (reply) => {
      if (!worker.stopped) worker.onmessage?.({ data: structuredClone(reply) } as MessageEvent<Reply>);
    });
    const worker: WorkerLike & { stopped: boolean } = {
      stopped: false,
      onmessage: null,
      onerror: null,
      postMessage: (request: Request) => receive(structuredClone(request)),
      terminate: () => (worker.stopped = true),
    };
    workers.push(worker);
    return worker;
  });
  // The names in these tests are not in the table of calls.
  const call = client.call.bind(client) as unknown as (name: string, arg?: unknown, options?: object) => Promise<unknown>;
  return { client, call, workers };
}

describe('conversation with the worker', () => {
  it('answers in order, about the project as it was when asked', async () => {
    const { client, call } = connect({ size: ({ project }) => project.decisions.size });
    client.open(projectWith());
    const before = call('size');
    client.change({ decisions: [['ilé', yes('ilé')]] });
    const after = call('size');
    expect(await Promise.all([before, after])).toEqual([0, 1]);
  });

  it('refuses calls about a project when none is open', async () => {
    const { client, call } = connect({ size: ({ project }) => project.decisions.size });
    client.open(projectWith());
    client.close();
    await expect(call('size')).rejects.toThrow('No project is open.');
  });

  it('carries errors over with their code and place', async () => {
    const { call } = connect({
      fail: () => {
        throw Object.assign(new RangeError('Bad verdict'), { code: 'bad-value', path: 'words.tsv', line: 7 });
      },
    });
    const error = await call('fail').catch((reason: unknown) => reason);
    expect(error).toBeInstanceOf(WorkerError);
    expect(error).toMatchObject({ name: 'RangeError', message: 'Bad verdict', code: 'bad-value', path: 'words.tsv', line: 7 });
    expect(toWire('just text')).toEqual({ name: 'Error', message: 'just text' });
  });

  it('reports progress', async () => {
    const { call } = connect({
      async count({ progress }) {
        for (let done = 1; done <= 3; done++) await progress(done, 3);
        return 'done';
      },
    });
    const seen: [number, number][] = [];
    expect(await call('count', undefined, { onProgress: (done: number, total: number) => seen.push([done, total]) })).toBe('done');
    expect(seen).toEqual([[1, 3], [2, 3], [3, 3]]);
  });

  it('stops a cancelled call at its next progress and goes on with the others', async () => {
    let steps = 0;
    const { call, workers } = connect({
      async long({ progress }) {
        for (; steps < 1000; steps++) await progress(steps, 1000);
      },
      quick: () => 'quick',
    });
    const abort = new AbortController();
    const long = call('long', undefined, { signal: abort.signal, onProgress: (done: number) => done === 5 && abort.abort() });
    const quick = call('quick');
    await expect(long).rejects.toMatchObject({ name: 'AbortError' });
    expect(await quick).toBe('quick');
    expect(steps).toBeLessThan(10);
    expect(workers).toHaveLength(1);
  });

  it('never starts a call that was cancelled while it waited', async () => {
    const gate = deferred();
    const second = vi.fn();
    const { call } = connect({ first: () => gate.promise, second });
    const first = call('first');
    const abort = new AbortController();
    const waiting = call('second', undefined, { signal: abort.signal });
    abort.abort();
    await expect(waiting).rejects.toMatchObject({ name: 'AbortError' });
    await expect(call('second', undefined, { signal: abort.signal })).rejects.toMatchObject({ name: 'AbortError' });
    gate.resolve();
    await first;
    await settle();
    expect(second).not.toHaveBeenCalled();
  });

  it('rejects at once when the argument cannot be copied', async () => {
    const { call } = connect({ echo: (_, arg) => arg });
    await expect(call('echo', () => 1)).rejects.toMatchObject({ name: 'DataCloneError' });
    expect(await call('echo', 'still there')).toBe('still there');
  });

  describe('when the worker does not listen or dies', () => {
    beforeEach(() => void vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }));
    afterEach(() => void vi.useRealTimers());
    const turn = () => new Promise((resolve) => setImmediate(resolve));

    it('replaces it after a second if others wait, and brings project and calls along', async () => {
      const stuck = vi.fn(() => new Promise(() => {}));
      const { client, call, workers } = connect({ stuck, size: ({ project }) => project.decisions.size });
      client.open(projectWith());
      client.change({ decisions: [['ilé', yes('ilé')]] });
      const abort = new AbortController();
      const blocked = call('stuck', undefined, { signal: abort.signal });
      const size = call('size');
      for (let index = 0; index < 5; index++) await turn();
      expect(stuck).toHaveBeenCalled();
      abort.abort();
      await expect(blocked).rejects.toMatchObject({ name: 'AbortError' });
      vi.advanceTimersByTime(999);
      expect(workers).toHaveLength(1);
      vi.advanceTimersByTime(1);
      expect(workers).toHaveLength(2);
      expect(workers[0]!.stopped).toBe(true);
      expect(await size).toBe(1);
      expect(stuck).toHaveBeenCalledTimes(1);
    });

    it('gives each waiting call the project it was made for, whichever is open by then', async () => {
      const { client, call, workers } = connect({ stuck: () => new Promise(() => {}), title: ({ project }) => project.info.title });
      const { info, ...rest } = projectWith();
      const titled = (title: string) => ({ ...info, title });
      client.open({ ...rest, info: titled('A') });
      const abort = new AbortController();
      const blocked = call('stuck', undefined, { signal: abort.signal });
      const titles = [call('title')];
      client.close();
      client.open({ ...rest, info: titled('B') });
      titles.push(call('title'));
      client.change({ set: { info: titled('B, renamed') } });
      titles.push(call('title'));
      for (let index = 0; index < 5; index++) await turn();
      abort.abort();
      await expect(blocked).rejects.toMatchObject({ name: 'AbortError' });
      vi.advanceTimersByTime(1000);
      expect(workers).toHaveLength(2);
      expect(await Promise.all(titles)).toEqual(['A', 'B', 'B, renamed']);
      client.change({ decisions: [['ilé', yes('ilé')]] });
      expect(await call('title')).toBe('B, renamed');
    });

    it('fails the calls of a crashed worker and gives the next ones a new one', async () => {
      const { client, call, workers } = connect({ stuck: () => new Promise(() => {}), size: ({ project }) => project.sources.length });
      client.open(projectWith([source('a', 'ilé')]));
      const lost = call('stuck');
      workers[0]!.onerror!({ message: 'out of memory' } as ErrorEvent);
      await expect(lost).rejects.toThrow('out of memory');
      expect(await call('size')).toBe(1);
      expect(workers).toHaveLength(2);
    });
  });

  it('hands bytes over instead of copying them', async () => {
    const posted: [Reply, Transferable[]][] = [];
    const bytes = new Uint8Array([1, 2, 3]);
    const receive = serve({ bytes: () => bytes }, (reply, transfer) => posted.push([reply, transfer]));
    receive({ type: 'call', id: 1, name: 'pack', arg: undefined });
    receive({ type: 'call', id: 2, name: 'bytes' as never, arg: undefined });
    await vi.waitFor(() => expect(posted.at(-1)).toEqual([{ type: 'result', id: 2, value: bytes }, [bytes.buffer]]));
    // A name that is not in the table is an error, not a crash.
    expect(posted[1]![0]).toMatchObject({ type: 'error', id: 1 });
  });
});

describe('the real calls', () => {
  it('pack a project and get it back, and merge a copy into it', async () => {
    const { client } = connect(calls);
    client.open(projectWith([source('a', 'Gbogbo ènìyàn ni a bí ní òmìnira.')], { decisions: new Map([['ọmọ', yes('ọmọ')]]) }));
    const bytes = await client.call('pack');
    const copy = await client.call('unpack', { bytes });
    expect(copy.sources[0]!.text).toBe('Gbogbo ènìyàn ni a bí ní òmìnira.');
    client.change({ decisions: [['ọmọ', null], ['ilé', yes('ilé')]] });
    const merged = await client.call('merge', { bytes, name: 'copy.spellseed' });
    expect(merged).toMatchObject({ conflicts: 0, change: { decisions: [['ọmọ', { verdict: 'yes' }]] } });
  });

  it('do not merge a project of another language', async () => {
    const { client } = connect(calls);
    client.open(projectWith());
    const bytes = await client.call('pack');
    const other = projectWith();
    client.open({ ...other, language: { ...other.language, tag: 'wo', name: 'Wolof' } });
    expect(await client.call('merge', { bytes, name: 'copy.spellseed' })).toEqual({ otherLanguage: 'Yorùbá' });
  });
});
