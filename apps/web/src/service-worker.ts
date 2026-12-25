/**
 * Keeps the whole app on the device, so it opens without a connection.
 *
 * One cache per build, named after the content of the build. A new version is fetched completely in the
 * background, copying over what did not change, and waits until the person agrees to reload or closes
 * the last tab. So a page never gets files from two versions.
 *
 * This file is not bundled: build/service-worker.ts fills in the two constants. Keep it free of imports.
 */

// Without this, WebKit from around the time of Safari 16.4 loses sight of the constants below, and nothing is kept.
'use strict';

declare const __VERSION__: string;
declare const __PRECACHE__: [path: string, hash: string][];

{
  const worker = globalThis as unknown as ServiceWorkerGlobalScope;
  const files = __PRECACHE__;
  // Several apps can share one origin (GitHub Pages), so the name says where this one lives.
  const prefix = `spellseed:${worker.registration.scope}:`;
  const cacheName = prefix + __VERSION__;
  /** Holds the content hashes of the cache it sits in, so that the next version knows what it can copy. */
  const LIST = '__files';

  const urlOf = (path: string) => new URL(path, worker.registration.scope).href;

  async function earlierCaches(): Promise<string[]> {
    return (await caches.keys()).filter((name) => name.startsWith(prefix) && name !== cacheName);
  }

  async function findUnchanged(): Promise<Map<string, Response>> {
    const found = new Map<string, Response>();
    for (const name of await earlierCaches()) {
      const cache = await caches.open(name);
      const list = await cache.match(urlOf(LIST));
      if (!list) continue;
      const old = new Map((await list.json()) as [string, string][]);
      for (const [path, hash] of files) {
        const response = old.get(path) === hash ? await cache.match(urlOf(path)) : undefined;
        if (response) found.set(path, response);
      }
    }
    return found;
  }

  async function install(): Promise<void> {
    const cache = await caches.open(cacheName);
    const unchanged = await findUnchanged();
    await Promise.all(
      files.map(async ([path]) => {
        const response = unchanged.get(path) ?? (await fetch(new Request(urlOf(path), { cache: 'reload' })));
        if (!response.ok) throw new Error(`${path}: ${response.status}`);
        // Some hosts redirect index.html to the folder. Browsers refuse a redirected response as an answer to opening a page.
        const { status, headers } = response;
        await cache.put(urlOf(path), response.redirected ? new Response(response.body, { status, headers }) : response);
      }),
    );
    // Last, so that a half-filled cache is never taken for a complete one.
    await cache.put(urlOf(LIST), new Response(JSON.stringify(files)));
  }

  async function activate(): Promise<void> {
    await Promise.all((await earlierCaches()).map((name) => caches.delete(name)));
    await worker.clients.claim();
  }

  async function answer(request: Request): Promise<Response> {
    const cache = await caches.open(cacheName);
    const { origin, pathname } = new URL(request.url);
    // Only this folder's own page: on a shared origin, other apps may live in folders below it.
    const wanted = origin + pathname === worker.registration.scope ? urlOf('index.html') : origin + pathname;
    return (await cache.match(wanted)) ?? fetch(request);
  }

  worker.addEventListener('install', (event) => event.waitUntil(install()));
  worker.addEventListener('activate', (event) => event.waitUntil(activate()));
  worker.addEventListener('message', (event) => {
    if (event.data === 'use-new-version') void worker.skipWaiting();
  });
  worker.addEventListener('fetch', (event) => {
    const { request } = event;
    if (request.method === 'GET' && request.url.startsWith(worker.registration.scope)) {
      event.respondWith(answer(request));
    }
  });
}
