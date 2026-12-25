import { request as send, type IncomingHttpHeaders, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { createServer } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addressOf, runningVersion, serve } from '../src/app/server.ts';

const files = new Map([
  ['index.html', '<!doctype html>'], ['sw.js', 'x'], ['assets/hunspell-abc.wasm', '\0asm'], ['assets/a.css', 'a{}'],
  ['fonts/Andika.woff2', 'w'], ['icons/mark.svg', '<svg/>'], ['manifest.webmanifest', '{}'],
].map(([name, content]) => [name!, new TextEncoder().encode(content)]));

/** A port that was free a moment ago. */
async function freePort(): Promise<number> {
  const probe = createServer().listen(0, '127.0.0.1');
  await new Promise((resolve) => probe.once('listening', resolve));
  const { port } = probe.address() as AddressInfo;
  await new Promise((resolve) => probe.close(resolve));
  return port;
}

let server: Server;
let port: number;
beforeAll(async () => {
  port = await freePort();
  server = (await serve(files, port, '1.2.3'))!;
});
afterAll(() => void server.close());

interface Answer {
  status: number;
  headers: IncomingHttpHeaders;
  body: string;
}

/** Unlike fetch, this sends paths and hosts exactly as they are. */
function ask(path: string, { method = 'GET', headers = {} }: { method?: string; headers?: Record<string, string> } = {}): Promise<Answer> {
  return new Promise((resolve, reject) => {
    send({ host: '127.0.0.1', port, path, method, headers }, (response) => {
      let body = '';
      response.setEncoding('utf8').on('data', (piece: string) => (body += piece)).on('end', () => resolve({ status: response.statusCode!, headers: response.headers, body }));
    }).on('error', reject).end();
  });
}

describe('the server of the app', () => {
  it.each([
    ['/', 'text/html; charset=utf-8'], ['/index.html?x=1', 'text/html; charset=utf-8'], ['/sw.js', 'text/javascript; charset=utf-8'],
    ['/assets/hunspell-abc.wasm', 'application/wasm'], ['/assets/a.css', 'text/css; charset=utf-8'], ['/fonts/Andika.woff2', 'font/woff2'],
    ['/icons/mark.svg', 'image/svg+xml'], ['/manifest.webmanifest', 'application/manifest+json'], ['/assets/%68unspell-abc.wasm', 'application/wasm'],
  ])('%s is %s', async (path, type) => {
    const { status, headers } = await ask(path);
    expect([status, headers['content-type']]).toEqual([200, type]);
    expect(headers['x-content-type-options']).toBe('nosniff');
  });

  it.each(['/../package.json', '/..%2f..%2fetc/passwd', '/%2e%2e/%2e%2e/etc/passwd', '//etc/passwd', '/assets/', '/assets', '/assets\\a.css', '/%00', '/%ff', '/index.html/', '/toString', '/__proto__', '/C:/Windows/win.ini'])(
    'has nothing at %s', async (path) => {
      expect((await ask(path)).status).toBe(404);
    });

  it('listens to this computer only', () => {
    expect((server.address() as AddressInfo).address).toBe('127.0.0.1');
  });

  it('does not answer to other names, which would let web pages elsewhere talk to it', async () => {
    for (const host of ['evil.example', `evil.example:${port}`, '127.0.0.1', `127.0.0.1:${port + 1}`, `127.0.0.1.evil.example:${port}`]) {
      const { status, body } = await ask('/', { headers: { Host: host } });
      expect([host, status]).toEqual([host, 421]);
      expect(body).not.toContain('doctype');
    }
  });

  it('sends "localhost" to the one address under which browsers keep the projects', async () => {
    const { status, headers } = await ask('/', { headers: { Host: `localhost:${port}` } });
    expect([status, headers.location]).toEqual([308, addressOf(port)]);
  });

  it('allows no other origin and no frames', async () => {
    const { headers } = await ask('/', { headers: { Origin: 'https://evil.example' } });
    expect(Object.keys(headers).filter((name) => name.startsWith('access-control'))).toEqual([]);
    expect(headers).toMatchObject({ 'x-frame-options': 'DENY', 'cross-origin-resource-policy': 'same-origin', 'content-security-policy': "frame-ancestors 'none'" });
  });

  it('only lets files be read', async () => {
    for (const method of ['POST', 'PUT', 'DELETE', 'OPTIONS']) {
      expect(await ask('/', { method })).toMatchObject({ status: 405, headers: { allow: 'GET, HEAD' } });
    }
    expect(await ask('/', { method: 'HEAD' })).toMatchObject({ status: 200, body: '', headers: { 'content-length': '15' } });
  });

  it('sends a file again only when it has changed', async () => {
    const { headers } = await ask('/sw.js');
    expect(headers['cache-control']).toBe('no-cache');
    expect(await ask('/sw.js', { headers: { 'If-None-Match': headers.etag! } })).toMatchObject({ status: 304, body: '' });
    expect((await ask('/', { headers: { 'If-None-Match': headers.etag! } })).status).toBe(200);
  });

  it('notices that a port is taken, and by whom', async () => {
    expect(await serve(files, port, '1.2.3')).toBeNull();
    expect(await runningVersion(port)).toBe('1.2.3');
    const other = createServer((socket) => socket.end('HTTP/1.1 200 OK\r\nServer: nginx\r\nContent-Length: 0\r\n\r\n')).listen(0, '127.0.0.1');
    await new Promise((resolve) => other.once('listening', resolve));
    expect(await runningVersion((other.address() as AddressInfo).port)).toBeNull();
    other.close();
    expect(await runningVersion(await freePort())).toBeNull();
  });
});
