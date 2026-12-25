/**
 * Unpacks a finished program and goes the whole way with it: from the example to a dictionary, and to the app in the browser.
 *
 *     node scripts/try-program.mjs release/spellseed-1.0.0-linux-x64.tar.gz
 *     node scripts/try-program.mjs release/spellseed-1.0.0.tgz                   the npm package, with the Node.js that runs this
 *     node scripts/try-program.mjs --command wine /some/folder/spellseed.exe     a program that starts in another way
 */
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const PORT = 7391;
const folder = mkdtempSync(join(tmpdir(), 'spellseed-try-'));

function stop(message) {
  throw new Error(message);
}

function unpack(archive) {
  // The tar of Windows and that of macOS understand zip as well. In Git Bash another tar comes first, which does not.
  const [program, ...args] = process.platform === 'win32' ? [join(process.env.SystemRoot, 'System32/tar.exe'), '-xf']
    : archive.endsWith('.zip') && process.platform === 'linux' ? ['unzip', '-q'] : ['tar', '-xf'];
  const { status, error } = spawnSync(program, [...args, resolve(archive)], { cwd: folder, stdio: 'inherit' });
  if (status !== 0) stop(`${archive} could not be unpacked${error ? `: ${error.message}` : ''}`);
  const [inside, ...more] = readdirSync(folder);
  if (inside === undefined || more.length > 0) stop(`${archive} should have exactly one folder in it`);
  const names = readdirSync(join(folder, inside));
  const isPackage = archive.endsWith('.tgz');
  const papers = isPackage ? ['LICENSE', 'NOTICE', 'README.md'] : ['CLI.md', 'LICENSE.txt', 'NOTICE.txt', 'README.txt', 'THIRD-PARTY-LICENCES.txt'];
  const missing = papers.filter((name) => !names.includes(name));
  if (missing.length > 0) stop(`${archive} has no ${missing.join(' and no ')}`);
  if (isPackage) return [process.execPath, join(folder, inside, 'dist/spellseed.js')];
  return [join(folder, inside, names.includes('spellseed.exe') ? 'spellseed.exe' : 'spellseed')];
}

function run([program, ...before], args) {
  const { status, stdout, stderr, error } = spawnSync(program, [...before, ...args], { cwd: folder, encoding: 'utf8' });
  if (status !== 0) stop(`spellseed ${args.join(' ')} ended with ${error?.message ?? status}\n${stdout}${stderr}`);
  console.log(`works: spellseed ${args.join(' ')}`);
  return stdout;
}

async function tryApp([program, ...before]) {
  const app = spawn(program, [...before, 'app', '--no-open', '--json', '--port', String(PORT)], { cwd: folder, stdio: ['ignore', 'pipe', 'inherit'] });
  const ended = new Promise((done) => app.once('exit', done));
  try {
    const said = await Promise.race([
      new Promise((done) => app.stdout.once('data', (data) => done(String(data)))),
      ended.then((code) => stop(`spellseed app ended at once, with ${code}`)),
    ]);
    const { address, alreadyRunning } = JSON.parse(said);
    if (alreadyRunning) stop(`Something is running at ${address} already`);
    const files = [...(await (await fetch(`${address}sw.js`)).text()).matchAll(/^\s*"([\w./-]+\.\w+)",$/gm)].map(([, name]) => name);
    if (files.length < 20) stop('sw.js does not list the files of the app');
    for (const name of ['', ...files]) {
      const { ok, status } = await fetch(address + name);
      if (!ok) stop(`${address}${name} answers ${status}`);
    }
    console.log(`works: spellseed app, with ${files.length} files`);
  } finally {
    app.kill();
    await ended;
  }
}

const [first, ...rest] = process.argv.slice(2);
if (first === undefined) stop('Which file? For example: node scripts/try-program.mjs release/spellseed-1.0.0-linux-x64.tar.gz');
try {
  const command = first === '--command' ? rest : unpack(first);
  const said = run(command, ['--version']).trim();
  if (said !== version) stop(`It says that it is version ${said}, not ${version}`);
  run(command, ['example', 'talori']);
  run(command, ['teach', 'talori', 'tala', 'talano', 'talaka', 'talan', 'talashi', 'talanoshi']);
  run(command, ['teach', 'talori', 'tala', '--accept-similar']);
  run(command, ['measure', 'talori']);
  run(command, ['build', 'talori']);
  const made = readdirSync(join(folder, 'talori/dist')).map((name) => /\.\w+$/.exec(name)?.[0]);
  for (const kind of ['.aff', '.dic', '.html', '.oxt', '.xpi', '.zip']) if (!made.includes(kind)) stop(`build made no ${kind} file`);
  const dictionary = ['talori/dist/mis-x-talori.aff', 'talori/dist/mis-x-talori.dic'];
  run(command, ['lint', ...dictionary]);
  // This one asks the real Hunspell, so it also shows that WebAssembly works.
  run(command, ['audit', ...dictionary, 'talori/texts']);
  await tryApp(command);
} finally {
  // Windows lets go of a program a moment after it has ended.
  rmSync(folder, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
}
