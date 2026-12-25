/**
 * Makes the programs that are a single file and need nothing installed, each packed with its licences:
 *
 *     node scripts/build-binaries.mjs                     Linux and Windows, for Intel/AMD and ARM
 *     node scripts/build-binaries.mjs windows-x64         only this one
 *     node scripts/build-binaries.mjs macos-arm64         for Macs, but nobody has tried these yet
 *
 * They are written into release/, with a list of SHA-256 sums. It needs Bun, which packs our program together
 * with a JavaScript engine. For each kind of computer, Bun downloads that engine once.
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { allBunLicences } from '../apps/cli/build/bun-licences.ts';
import { bundle, buildWebApp, CLI, REPOSITORY, runOrStop, thirdPartyLicences, VERSION, WASM } from '../apps/cli/build/parts.mjs';
import { setWindowsDetails } from '../apps/cli/build/windows-details.mjs';
import { writeZip } from '../packages/core/src/index.ts';

/** "Baseline" also runs on processors from before 2013, which is what many schools have. */
const TARGETS = {
  'linux-x64': 'bun-linux-x64-baseline',
  'linux-arm64': 'bun-linux-arm64',
  'windows-x64': 'bun-windows-x64-baseline',
  'windows-arm64': 'bun-windows-arm64',
  'macos-x64': 'bun-darwin-x64-baseline',
  'macos-arm64': 'bun-darwin-arm64',
};
const USUAL = Object.keys(TARGETS).filter((name) => !name.startsWith('macos'));

const RELEASE = join(REPOSITORY, 'release');
const STAGING = join(RELEASE, '.staging');
const SUMS = 'SHA256SUMS.txt';

function bunVersion() {
  const { stdout, error } = spawnSync('bun', ['--version'], { encoding: 'utf8' });
  if (error) throw new Error('Bun is missing. Install it as described at https://bun.com/docs/installation, or with: npm install --global bun');
  return stdout.trim();
}

function bunLicence(version) {
  const [list, texts] = [`bun-${version}.md`, `bun-${version}-texts.txt`].map((name) => join(CLI, 'build/bun-licences', name));
  if (!existsSync(list) || !existsSync(texts)) {
    throw new Error(`The licences of what is inside of Bun ${version} are missing. Get them with: node scripts/gather-bun-licences.ts ${version}`);
  }
  const relinking = `The program inside is the file dist/spellseed.js of the npm package "spellseed" ${VERSION}. With a Bun of your own, you can pack it yourself: scripts/build-binaries.mjs in the source code of Spellseed.`;
  return { title: `Bun ${version}, which runs this program`, licence: 'MIT and others', text: `${relinking}\n\n${allBunLicences(readFileSync(list, 'utf8'), readFileSync(texts, 'utf8'))}` };
}

function readMe(target) {
  const begin = target.startsWith('windows') ? `Double-click spellseed.exe. A window with text opens, and then the app in your
browser. Leave the window open while you work.

Windows may say that it does not know this program. It is not signed, because
that costs money every year. If you got it from a place you trust, choose
"More info" and then "Run anyway".

On the command line, go to this folder and type:

    .\\spellseed --help` : `In a terminal, go to this folder and type:

    ./spellseed app

This opens the app in your browser. All other commands are listed by:

    ./spellseed --help

To have the program at hand in every folder, copy it to one that your shell
searches, for example:

    cp spellseed ~/.local/bin/`;
  return `Spellseed ${VERSION}
Grow a spell checker for your language from texts you already have.

${begin}

The guide to the commands is in CLI.md. Everything happens on your computer,
and nothing is sent anywhere.
`;
}

/** 1980, the same as in the zip files: the date of a build would make every archive a different one. */
const DATE = Date.UTC(1980, 0, 1) / 1000;

/** Files in the way tar has stored them since 1988. */
function tar(folder, files) {
  const blocks = files.flatMap(({ name, content, mode }) => {
    const header = Buffer.alloc(512);
    const octal = (value, length) => `${value.toString(8).padStart(length - 1, '0')}\0`;
    header.write(`${folder}/${name}`, 0);
    header.write(octal(mode, 8), 100);
    header.write(octal(0, 8) + octal(0, 8), 108);
    header.write(octal(content.length, 12) + octal(DATE, 12), 124);
    header.write('        0', 148);
    header.write('ustar\0' + '00', 257);
    header.write(octal(header.reduce((sum, byte) => sum + byte, 0), 7), 148);
    return [header, content, Buffer.alloc((512 - (content.length % 512)) % 512)];
  });
  return Buffer.concat([...blocks, Buffer.alloc(1024)]);
}

function compile(target, script) {
  const isWindows = target.startsWith('windows');
  const file = join(STAGING, isWindows ? 'spellseed.exe' : 'spellseed');
  rmSync(file, { force: true });
  // The last two: settings that lie around where somebody starts the program are not meant for it.
  runOrStop('bun', [
    'build', script, '--compile', `--target=${TARGETS[target]}`, '--outfile', file,
    '--no-compile-autoload-dotenv', '--no-compile-autoload-bunfig',
  ], { cwd: STAGING, stdio: ['ignore', 'ignore', 'inherit'] }, `Packing the program for ${target}`);
  const program = readFileSync(file);
  if (isWindows) {
    setWindowsDetails(program, {
      icon: readFileSync(join(CLI, 'build/spellseed.ico')),
      version: VERSION,
      texts: {
        CompanyName: 'The Spellseed contributors', FileDescription: 'Spellseed', InternalName: 'spellseed',
        LegalCopyright: 'Apache License 2.0', OriginalFilename: 'spellseed.exe', ProductName: 'Spellseed',
      },
    });
  }
  return program;
}

function pack(target, program, papers) {
  const folder = `spellseed-${VERSION}-${target}`;
  if (target.startsWith('windows')) {
    // Older versions of Notepad show a text without \r as one long line.
    const texts = papers.map(({ name, text }) => [name, Buffer.from(text.replaceAll('\n', '\r\n'))]);
    const name = `${folder}.zip`;
    writeFileSync(join(RELEASE, name), writeZip([['spellseed.exe', program], ...texts].map(([file, content]) => [`${folder}/${file}`, content])));
    return name;
  }
  const texts = papers.map(({ name, text }) => ({ name, content: Buffer.from(text), mode: 0o644 }));
  const name = `${folder}.tar.gz`;
  writeFileSync(join(RELEASE, name), gzipSync(tar(folder, [{ name: 'spellseed', content: program, mode: 0o755 }, ...texts]), { level: 9 }));
  return name;
}

/** Starts the program that fits this computer, so that a release that does not run gets noticed here. */
function tryOut(target, program) {
  const here = `${{ win32: 'windows', darwin: 'macos' }[process.platform] ?? process.platform}-${process.arch}`;
  if (target !== here) return;
  const file = join(STAGING, process.platform === 'win32' ? 'try.exe' : 'try');
  writeFileSync(file, program);
  chmodSync(file, 0o755);
  const { stdout } = spawnSync(file, ['--version'], { encoding: 'utf8' });
  if (stdout?.trim() !== VERSION) throw new Error(`The program for ${target} does not start.`);
}

const asked = process.argv.slice(2);
const unknown = asked.find((name) => !Object.hasOwn(TARGETS, name));
if (unknown !== undefined) throw new Error(`There is no target "${unknown}". Possible: ${Object.keys(TARGETS).join(', ')}`);

const licences = thirdPartyLicences([bunLicence(bunVersion())]);
const licence = readFileSync(join(CLI, 'LICENSE'), 'utf8');
const notice = readFileSync(join(CLI, 'NOTICE'), 'utf8');
const guide = readFileSync(join(REPOSITORY, 'docs/CLI.md'), 'utf8');

rmSync(STAGING, { recursive: true, force: true });
mkdirSync(STAGING, { recursive: true });
try {
  const web = join(STAGING, 'web');
  buildWebApp(web);
  const names = readdirSync(web, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile())
    .map(({ parentPath, name }) => join(parentPath, name).slice(web.length + 1).replaceAll('\\', '/')).sort();
  writeFileSync(join(STAGING, 'web.zip'), writeZip(names.map((name) => [name, readFileSync(join(web, name))])));
  copyFileSync(WASM, join(STAGING, 'hunspell.wasm'));
  await bundle('binary.ts', join(STAGING, 'spellseed.js'), ['bun:ffi', '*.zip', '*.wasm']);

  for (const target of asked.length > 0 ? asked : USUAL) {
    const program = compile(target, 'spellseed.js');
    tryOut(target, program);
    const name = pack(target, program, [
      { name: 'README.txt', text: readMe(target) }, { name: 'CLI.md', text: guide }, { name: 'LICENSE.txt', text: licence },
      { name: 'NOTICE.txt', text: notice }, { name: 'THIRD-PARTY-LICENCES.txt', text: licences },
    ]);
    console.log(`release/${name}`);
  }
} finally {
  rmSync(STAGING, { recursive: true, force: true });
}

const ours = readdirSync(RELEASE).filter((name) => name.startsWith(`spellseed-${VERSION}-`)).sort();
const sums = ours.map((name) => `${createHash('sha256').update(readFileSync(join(RELEASE, name))).digest('hex')}  ${name}\n`);
writeFileSync(join(RELEASE, SUMS), sums.join(''));
console.log(`release/${SUMS}`);
