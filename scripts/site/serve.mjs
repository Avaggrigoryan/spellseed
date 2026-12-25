/**
 * Serves apps/web/dist with the headers that Vercel or Netlify would send, to try them before anything is published:
 *
 *     node scripts/site/serve.mjs vercel 4701
 */
import { readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { headersOf } from './headers.mjs';

const [host = 'vercel', port = '4317'] = process.argv.slice(2);
const folder = fileURLToPath(new URL('../../apps/web/dist/', import.meta.url));
const headers = headersOf(host);

/** As the services answer. The service worker and WebAssembly insist on the right type. */
const TYPES = {
  '.css': 'text/css; charset=utf-8', '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.png': 'image/png',
  '.svg': 'image/svg+xml', '.txt': 'text/plain; charset=utf-8', '.wasm': 'application/wasm', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2',
};

createServer((request, response) => {
  const { pathname } = new URL(request.url, 'http://localhost');
  const file = join(folder, normalize(pathname === '/' ? '/index.html' : pathname));
  if (!statSync(file, { throwIfNoEntry: false })?.isFile()) return void response.writeHead(404, headers(pathname)).end('Not found');
  response.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream', ...headers(pathname) }).end(readFileSync(file));
}).listen(Number(port), '127.0.0.1', () => console.log(`http://127.0.0.1:${port}/ with the headers for ${host}`));
