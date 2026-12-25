/**
 * Looks for things that have to agree in several files, and that no other test compares:
 *
 *     npm run check                 always true, also between releases
 *     npm run check -- v1.2.0       before this tag: is everything ready to be called so?
 */
import { existsSync, globSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { headersOf, HOSTS } from './site/headers.mjs';

process.chdir(fileURLToPath(new URL('..', import.meta.url)));
const read = (name) => readFileSync(name, 'utf8');
const json = (name) => JSON.parse(read(name));
const wrong = [];
const check = (isRight, message) => void (isRight || wrong.push(message));

// One version for everything.
const { version, workspaces } = json('package.json');
const manifests = globSync(workspaces.map((folder) => `${folder}/package.json`));
const locked = json('package-lock.json').packages;
for (const name of manifests) {
  const folder = name.replaceAll('\\', '/').replace('/package.json', '');
  check(json(name).version === version, `${name} has version ${json(name).version}, package.json has ${version}`);
  check(locked[folder]?.version === version, `package-lock.json has another version for ${folder}. Run: npm install --package-lock-only`);
}
check(locked['']?.version === version, 'package-lock.json has another version than package.json. Run: npm install --package-lock-only');
const cited = /^version: ['"]?([\d.]+)/m.exec(read('CITATION.cff'))?.[1];
check(cited === version, `CITATION.cff has version ${cited}, package.json has ${version}`);
for (const [text, , named] of read('README.md').matchAll(/(spellseed-)(\d+\.\d+\.\d+)[\w.-]*/g)) check(named === version, `README.md says ${text}, package.json has version ${version}`);

// The npm package brings its own copies.
for (const name of ['LICENSE', 'NOTICE']) check(read(name) === read(`apps/cli/${name}`), `${name} and apps/cli/${name} differ`);

const bun = read('.bun-version').trim();
for (const name of [`bun-${bun}.md`, `bun-${bun}-texts.txt`]) check(existsSync(`apps/cli/build/bun-licences/${name}`), `.bun-version says ${bun}, but ${name} is not in apps/cli/build/bun-licences`);

// The content policy: the same everywhere, plus the one rule that only works as a header.
const policy = /http-equiv="Content-Security-Policy"\s+content="([^"]+)"/.exec(read('apps/web/index.html'))[1];
const PATHS = { '/': 'no-cache', '/index.html': 'no-cache', '/sw.js': 'no-cache', '/assets/a-12345678.js': 'public, max-age=31536000, immutable', '/fonts/a.woff2': undefined };
for (const host of HOSTS) {
  const headers = headersOf(host);
  for (const [path, caching] of Object.entries(PATHS)) {
    const sent = headers(path);
    check(sent['Content-Security-Policy'] === `${policy}; frame-ancestors 'none'`, `${host}: the content policy for ${path} is not the one of apps/web/index.html with "; frame-ancestors 'none'" added`);
    check(sent['Cache-Control'] === caching, `${host}: Cache-Control for ${path} is ${sent['Cache-Control']}, it should be ${caching}`);
    check(sent['X-Content-Type-Options'] === 'nosniff' && sent['Referrer-Policy'] === 'no-referrer', `${host}: a header is missing for ${path}`);
  }
}

// A tag of an action can be moved to other code by whoever takes over its account. A commit cannot.
for (const name of globSync('.github/workflows/*.yml')) {
  for (const [, action] of read(name).matchAll(/^\s*(?:- )?uses: (.*)$/gm)) {
    check(/^\.\//.test(action) || /^[\w.-]+\/[\w./-]+@[0-9a-f]{40} # v\d+\.\d+\.\d+$/.test(action), `${name}: "${action}" needs the full commit and its version, like owner/name@<40 letters> # v1.2.3`);
  }
}

const [tag] = process.argv.slice(2);
if (tag !== undefined) {
  check(tag === `v${version}`, `The tag is ${tag}, but package.json has version ${version}`);
  check(read('CHANGELOG.md').split('\n').includes(`## ${version}`), `CHANGELOG.md has no part "## ${version}"`);
}

wrong.forEach((message) => console.error(`- ${message}`));
console.log(wrong.length === 0 ? `All agree. Version ${version}.` : `\n${wrong.length} to repair.`);
process.exitCode = wrong.length === 0 ? 0 : 1;
