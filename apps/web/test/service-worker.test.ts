import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderServiceWorker, type PrecacheEntry } from '../build/service-worker.ts';

const source = readFileSync(join(import.meta.dirname, '../src/service-worker.ts'), 'utf8');
const SCOPE = 'https://example.org/spellseed/';

/** As much of the Cache API as the worker uses. */
class FakeCaches {
  readonly stores = new Map<string, Map<string, Response>>();
  async open(name: string) {
    const store = this.stores.get(name) ?? new Map<string, Response>();
    this.stores.set(name, store);
    return {
      match: async (url: string) => store.get(url)?.clone(),
      put: async (url: string, response: Response) => void store.set(url, response),
    };
  }
  keys = async () => [...this.stores.keys()];
  delete = async (name: string) => this.stores.delete(name);
}

let caches: FakeCaches;
/** What the server has. */
let site: Record<string, string>;
const fetchFile = vi.fn(async (request: Request) => {
  const body = site[request.url.replace(SCOPE, '')];
  return body === undefined ? new Response('', { status: 404 }) : new Response(body);
});

beforeEach(() => {
  caches = new FakeCaches();
  fetchFile.mockClear();
});

/** Starts the worker of a build in which every file's hash is its content. */
async function start(files: Record<string, string>) {
  site = files;
  const code = await renderServiceWorker(source, Object.entries(files));
  const listeners = new Map<string, (event: unknown) => void>();
  const skipWaiting = vi.fn();
  runInNewContext(code, {
    caches, fetch: fetchFile, URL, Request, Response, Map, Promise, JSON,
    registration: { scope: SCOPE },
    clients: { claim: async () => undefined },
    skipWaiting,
    addEventListener: (name: string, listener: (event: unknown) => void) => listeners.set(name, listener),
  });
  const lifecycle = async (name: string) => {
    let work: Promise<unknown> = Promise.resolve();
    listeners.get(name)!({ waitUntil: (promise: Promise<unknown>) => (work = promise) });
    await work;
  };
  return {
    skipWaiting,
    install: () => lifecycle('install'),
    activate: () => lifecycle('activate'),
    message: (data: unknown) => listeners.get('message')!({ data }),
    /** The answer as text, or null when the worker leaves the request to the browser. */
    async get(url: string, method = 'GET'): Promise<string | null> {
      let answer: Promise<Response> | null = null;
      listeners.get('fetch')!({ request: new Request(url, { method }), respondWith: (given: Promise<Response>) => (answer = given) });
      return answer && (await (answer as Promise<Response>)).text();
    },
  };
}

const V1 = { 'index.html': 'page 1', 'assets/app-1.js': 'app 1', 'fonts/a.woff2': 'font' };
const V2 = { 'index.html': 'page 2', 'assets/app-2.js': 'app 2', 'fonts/a.woff2': 'font' };

describe('renderServiceWorker', () => {
  it('names the version after the content, not after the order of the files', async () => {
    const files: PrecacheEntry[] = [['a.js', '1'], ['b.js', '2']];
    const one = await renderServiceWorker(source, files);
    expect(await renderServiceWorker(source, [...files].reverse())).toBe(one);
    expect(await renderServiceWorker(source, [['a.js', '1'], ['b.js', '3']])).not.toBe(one);
    expect(one).not.toMatch(/__VERSION__|__PRECACHE__|interface|as unknown/);
  });

  it('runs in strict mode, which WebKit from around the time of Safari 16.4 needs', async () => {
    const code = await renderServiceWorker(`${source}\nresult = (function () { return this === undefined; })();`, []);
    const context = { registration: { scope: SCOPE }, addEventListener: () => undefined, result: false };
    runInNewContext(code, context);
    expect(context.result).toBe(true);
  });
});

describe('service worker', () => {
  it('serves the whole app without a connection', async () => {
    const worker = await start(V1);
    await worker.install();
    await worker.activate();
    site = {};
    fetchFile.mockClear();
    expect(await worker.get(SCOPE)).toBe('page 1');
    expect(await worker.get(`${SCOPE}?utm=x`)).toBe('page 1');
    expect(await worker.get(`${SCOPE}fonts/a.woff2`)).toBe('font');
    expect(fetchFile).not.toHaveBeenCalled();
  });

  it('keeps out of what is not its business', async () => {
    const worker = await start(V1);
    await worker.install();
    expect(await worker.get('https://example.org/other/')).toBeNull();
    expect(await worker.get(SCOPE, 'POST')).toBeNull();
    // Another app in a folder below ours gets its own page from the network.
    site = { 'other-app/': 'other app' };
    expect(await worker.get(`${SCOPE}other-app/`)).toBe('other app');
  });

  it('fetches only what changed, and leaves the old version alone until it takes over', async () => {
    const old = await start(V1);
    await old.install();
    await old.activate();
    fetchFile.mockClear();
    const next = await start(V2);
    await next.install();
    expect(fetchFile.mock.calls.map(([request]) => request.url.replace(SCOPE, '')).sort()).toEqual(['assets/app-2.js', 'index.html']);
    expect(next.skipWaiting).not.toHaveBeenCalled();
    expect(await old.get(SCOPE)).toBe('page 1');
    expect(await old.get(`${SCOPE}assets/app-1.js`)).toBe('app 1');

    next.message('something else');
    expect(next.skipWaiting).not.toHaveBeenCalled();
    next.message('use-new-version');
    expect(next.skipWaiting).toHaveBeenCalledTimes(1);
    await next.activate();
    expect(caches.stores.size).toBe(1);
    expect(await next.get(SCOPE)).toBe('page 2');
    expect(await next.get(`${SCOPE}fonts/a.woff2`)).toBe('font');
  });

  it('does not install when a file is missing, and never copies from a half-filled cache', async () => {
    const broken = await start(V1);
    site = { 'index.html': 'page 1', 'fonts/a.woff2': 'half a font' };
    await expect(broken.install()).rejects.toThrow('assets/app-1.js: 404');
    const next = await start(V2);
    await next.install();
    expect(await next.get(`${SCOPE}fonts/a.woff2`)).toBe('font');
  });

  it('leaves the caches of other apps on the same server alone', async () => {
    await caches.open('spellseed:https://example.org/another-copy/:123');
    await caches.open('somebody-else');
    const worker = await start(V1);
    await worker.install();
    await worker.activate();
    expect(caches.stores.size).toBe(3);
  });
});
