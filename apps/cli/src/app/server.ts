import { createHash } from 'node:crypto';
import { createServer, get, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import path from 'node:path';

/**
 * Serves the web app to the browser on the same computer, and to nobody else. It only knows the files of the
 * app, held in memory, so there is no address that leads to any other file.
 */

/** One address only: "localhost" can mean several, and browsers keep the projects of each address apart. */
export const HOST = '127.0.0.1';
const NAME = 'Spellseed';

const TYPES: Record<string, string> = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
  '.wasm': 'application/wasm',
  '.webmanifest': 'application/manifest+json',
  '.woff2': 'font/woff2',
};

/** For the browser: do not guess types, do not let other pages show this one in a frame or load parts of it. */
const PROTECTION = {
  'Content-Security-Policy': "frame-ancestors 'none'",
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
};

export const addressOf = (port: number): string => `http://${HOST}${port === 80 ? '' : `:${port}`}/`;

interface Page {
  type: string;
  tag: string;
  content: Uint8Array;
}

function pagesFrom(files: ReadonlyMap<string, Uint8Array>): Map<string, Page> {
  const pages = new Map([...files].map(([name, content]) => [`/${name}`, {
    type: TYPES[path.posix.extname(name)] ?? 'application/octet-stream',
    tag: `"${createHash('sha256').update(content).digest('base64url').slice(0, 22)}"`,
    content,
  }]));
  const start = pages.get('/index.html');
  if (start === undefined) throw new Error('The web app is missing from this program.');
  return pages.set('/', start);
}

/** The path that was asked for, or null when it cannot be read. */
function pathOf({ url = '/' }: IncomingMessage): string | null {
  try {
    return decodeURIComponent(url.split(/[?#]/, 1)[0]!);
  } catch {
    return null;
  }
}

function respond(request: IncomingMessage, response: ServerResponse, pages: ReadonlyMap<string, Page>, port: number, version: string): void {
  const say = (status: number, text: string, headers: Record<string, string> = {}): void => {
    response.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8', ...headers });
    response.end(request.method === 'HEAD' ? undefined : `${text}\n`);
  };
  response.setHeader('Server', `${NAME}/${version}`);
  for (const [name, value] of Object.entries(PROTECTION)) response.setHeader(name, value);

  // A page elsewhere can point its own name at this computer. Its requests then still carry that name.
  const { host } = request.headers;
  if (host !== new URL(addressOf(port)).host) {
    if (host === `localhost:${port}`) say(308, `Moved to ${addressOf(port)}`, { Location: addressOf(port) });
    else say(421, 'This address is only for the browser on this computer.');
    return;
  }
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    say(405, 'Only GET and HEAD work here.', { Allow: 'GET, HEAD' });
    return;
  }
  const page = pages.get(pathOf(request) ?? '');
  if (page === undefined) {
    say(404, 'There is nothing here.');
    return;
  }
  // "no-cache" means: ask each time whether it is still the same.
  const headers = { 'Content-Type': page.type, ETag: page.tag, 'Cache-Control': 'no-cache' };
  if (request.headers['if-none-match'] === page.tag) {
    response.writeHead(304, headers).end();
    return;
  }
  response.writeHead(200, { ...headers, 'Content-Length': page.content.length });
  response.end(request.method === 'HEAD' ? undefined : page.content);
}

/** Starts the server, or returns null when another program has this port. */
export function serve(files: ReadonlyMap<string, Uint8Array>, port: number, version: string): Promise<Server | null> {
  const pages = pagesFrom(files);
  const server = createServer((request, response) => respond(request, response, pages, port, version));
  return new Promise((resolve, reject) => {
    server.once('error', (error: NodeJS.ErrnoException) => {
      // EACCES is what Windows says about ports it has set aside.
      if (error.code === 'EADDRINUSE' || error.code === 'EACCES') resolve(null);
      else reject(error);
    });
    server.listen({ port, host: HOST, exclusive: true }, () => resolve(server));
  });
}

/** The version of a Spellseed that answers on this port already, or null when it is another program or none. */
export function runningVersion(port: number): Promise<string | null> {
  return new Promise((resolve) => {
    const request = get({ host: HOST, port, path: '/', timeout: 2000 }, (response) => {
      response.resume();
      const [name, version] = String(response.headers.server ?? '').split('/');
      resolve(name === NAME && version ? version : null);
    });
    request.once('error', () => resolve(null));
    request.once('timeout', () => request.destroy());
  });
}
