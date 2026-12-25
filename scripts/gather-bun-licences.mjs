/**
 * Gathers the licence texts of everything inside Bun, for apps/cli/build/bun-licences:
 *
 *     node scripts/gather-bun-licences.ts 1.4.5
 *
 * Bun's own LICENSE.md only links to most of them, but nearly all ask that their text goes along with the program.
 * This follows its links, at the versions Bun is built from where it says so. Needed once for each version of Bun.
 * It stops when a text cannot be found: add the place to ELSEWHERE then.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { licenceText } from '../packages/exporters/src/licences.ts';
import { linkedNames, writeTexts } from '../apps/cli/build/bun-licences.ts';

const version = process.argv[2];
if (!/^\d+\.\d+\.\d+$/.test(version ?? '')) throw new Error('Which version of Bun? For example: node scripts/gather-bun-licences.ts 1.4.5');
const FOLDER = fileURLToPath(new URL('../apps/cli/build/bun-licences', import.meta.url));
const RAW = 'https://raw.githubusercontent.com';
const BUN = `${RAW}/oven-sh/bun/bun-v${version}`;

/** The usual names of the file. */
const USUAL = ['LICENSE', 'LICENSE.md', 'LICENSE.txt', 'LICENSE.TXT', 'LICENCE', 'License', 'license', 'license.md', 'license.txt', 'COPYING', 'MIT-LICENSE.txt', 'LICENSE-MIT.txt', 'LICENSE-MIT', 'LICENSE-APACHE'];
/** Libraries with more than one text, or one under another name. */
const FILES = {
  'libjpeg-turbo': ['LICENSE.md', 'README.ijg'],
  lsquic: ['LICENSE', 'LICENSE.chrome'],
};
/** What the list names without a link that leads to the text: [place, files]. */
const ELSEWHERE = {
  libbase64: ['aklomp/base64/master', ['LICENSE']],
  uWebsockets: ['uNetworking/uWebSockets/master', ['LICENSE']],
  '@next/eslint-plugin-next': ['vercel/next.js/canary', ['license.md']],
  acorn: ['acornjs/acorn/master/acorn', ['LICENSE']],
  'acorn-walk': ['acornjs/acorn/master/acorn-walk', ['LICENSE']],
  'oxc-toml (crate)': ['oxc-project/oxc-toml/HEAD', ['LICENSE']],
  'sort-package-json (crate)': ['oxc-project/sort-package-json/HEAD', ['LICENSE']],
  espree: ['eslint/js/main/packages/espree', ['LICENSE']],
  'LLVM libc++abi': ['llvm/llvm-project/llvmorg-19.1.0/libcxxabi', ['LICENSE.TXT']],
};
/** Published without a licence file. Their package.json is all there is: [licence, publisher]. */
const ONLY_STATED = { 'postcss-media-query-parser': ['MIT', 'dryoma'], '@handlebars/parser': ['ISC', 'handlebars-lang on GitHub'], Bun: ['MIT', 'Oven and the contributors of Bun'] };
/** In the program, going by Bun's build files, but not in its list. */
const NOT_LISTED = { hdrhistogram: ['LICENSE.txt', 'COPYING.txt'], 'rust-argon2': ['LICENSE-MIT', 'LICENSE-APACHE'] };

const ISC = `Permission to use, copy, modify, and/or distribute this software for any
purpose with or without fee is hereby granted, provided that the above
copyright notice and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH
REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY
AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT,
INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM
LOSS OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR
OTHER TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR
PERFORMANCE OF THIS SOFTWARE.
`;

async function get(url, as = 'text') {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(url);
      if (response.status === 404) return null;
      if (response.ok) return as === 'text' ? await response.text() : Buffer.from(await response.arrayBuffer());
      if (attempt === 3) throw new Error(`${url}: ${response.status}`);
    } catch (error) {
      if (attempt === 3) throw error;
    }
  }
}

function stated(name, [licence, publisher]) {
  // Without the line that names an owner, because theirs is not known.
  const terms = { MIT: licenceText('MIT', '', '').replace(/^.*\n+/, ''), ISC }[licence];
  return `${name} comes without a file with its licence. It says that it is under the ${licence} licence, and it is published by\n${publisher}. This is the text of that licence:\n\n${terms}`;
}

/** The first of the files that is there, and the NOTICE that the Apache licence asks to pass on. */
async function fromRepository(place, files) {
  const found = [];
  for (const file of files ?? USUAL) {
    const text = await get(`${RAW}/${place}/${file}`);
    if (text !== null && text.trim() !== '') found.push(text);
    if (files === undefined && found.length > 0) break;
  }
  if (files !== undefined && found.length < files.length) return null;
  if (found.length === 0) return null;
  for (const file of ['NOTICE', 'NOTICE.txt', 'NOTICE.md']) {
    const notice = await get(`${RAW}/${place}/${file}`);
    if (notice !== null) {
      found.push(notice);
      break;
    }
  }
  return found.join('\n\n');
}

const commentAtTheTop = (source) => /^\/\*([\s\S]*?)\*\//.exec(source)[1].replace(/^ \* ?/gm, '');

async function fromNpm(name) {
  const about = JSON.parse(await get(`https://registry.npmjs.org/${name}/latest`));
  const archive = gunzipSync(await get(about.dist.tarball, 'bytes'));
  for (let at = 0; at + 512 <= archive.length && archive[at] !== 0;) {
    const field = (from, length) => archive.toString('latin1', at + from, at + from + length).replace(/\0.*$/s, '');
    const size = parseInt(field(124, 12), 8);
    if (/^[^/]+\/(licen[cs]e|copying)[^/]*$/i.test(field(0, 100))) return archive.toString('utf8', at + 512, at + 512 + size);
    at += 512 + Math.ceil(size / 512) * 512;
  }
  const repository = /github\.com[/:]([^/]+\/[^/#]+?)(?:\.git)?(?:[/#]|$)/.exec(about.repository?.url ?? '')?.[1];
  return repository ? fromRepository(`${repository}/HEAD`) : null;
}

/** repository and commit of each library that Bun is built from */
async function pinned() {
  const found = new Map();
  const index = await get(`${BUN}/scripts/build/deps/index.ts`);
  for (const [, file] of index.matchAll(/from "\.\/([\w-]+)\.ts"/g)) {
    const source = await get(`${BUN}/scripts/build/deps/${file}.ts`);
    const repository = /repo:\s*"([^"]+)"/.exec(source)?.[1] ?? (file === 'webkit' ? 'oven-sh/WebKit' : undefined);
    const commit = /_(?:COMMIT|VERSION) = "([^"]+)"/.exec(source)?.[1];
    if (repository && commit) found.set(file, `${repository}/${commit}`);
    else console.log(`No commit named in deps/${file}.ts`);
  }
  return found;
}

const SAME = { lolhtml: 'lol-html', lshpack: 'ls-hpack', lsqpack: 'ls-qpack', picohttpparser: 'picohttp', zlib: 'zlib-ng', cares: 'c-ares' };
const commits = new Map([...(await pinned())].map(([file, place]) => [SAME[file] ?? file, place]));

const list = await get(`${BUN}/LICENSE.md`);
const texts = [];
const missing = [];
const keep = (name, text) => (text === null ? missing.push(name) : texts.push({ name, text }));

keep('Bun', stated('Bun', ONLY_STATED.Bun));
const webkit = commits.get('webkit');
keep('JavaScriptCore and WebKit', await fromRepository(`${webkit}/Source`, ['JavaScriptCore/COPYING.LIB', 'WebCore/LICENSE-LGPL-2', 'WebCore/LICENSE-LGPL-2.1', 'WebCore/LICENSE-APPLE']));
for (const [name, files] of Object.entries(NOT_LISTED)) keep(name, commits.has(name) ? await fromRepository(commits.get(name), files) : null);

for (const { name, link } of linkedNames(list)) {
  const [, place, , ref, path] = /github\.com\/([^/]+\/[^/#]+)(?:\/(tree|blob)\/([^/]+)\/?([^#]*))?/.exec(link) ?? [];
  let text = null;
  if (ONLY_STATED[name]) text = stated(name, ONLY_STATED[name]);
  else if (ELSEWHERE[name]) text = await fromRepository(...ELSEWHERE[name]);
  else if (name === 'picohttp') text = commentAtTheTop(await get(`${RAW}/${commits.get(name)}/picohttpparser.h`));
  else if (commits.has(name)) {
    const pin = commits.get(name);
    // Some name a commit that GitHub does not show under the original repository.
    text = await fromRepository(pin, FILES[name]) ?? await fromRepository(pin.replace(/[^/]+$/, 'HEAD'), FILES[name]);
  }
  else if (place) {
    if (path) text = await fromRepository(`${place}/${ref}/${path}`);
    text ??= await fromRepository(`${place}/${ref ?? 'HEAD'}`);
  } else if (link.includes('npmjs.com/package/')) text = await fromNpm(link.split('/package/')[1]);
  keep(name, text);
}
console.log(`${texts.length} parts`);
if (missing.length > 0) throw new Error(`No text found for: ${missing.join(', ')}`);

mkdirSync(FOLDER, { recursive: true });
writeFileSync(join(FOLDER, `bun-${version}.md`), list);
writeFileSync(join(FOLDER, `bun-${version}-texts.txt`), writeTexts(texts));
