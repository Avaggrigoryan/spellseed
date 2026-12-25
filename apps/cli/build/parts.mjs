import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { engineLicenceNotice } from '../../../packages/engine/src/licence.ts';

/** What the npm package and the single-file programs have in common. */

export const REPOSITORY = fileURLToPath(new URL('../../..', import.meta.url));
export const CLI = join(REPOSITORY, 'apps/cli');
export const WASM = join(REPOSITORY, 'node_modules/hunspell-wasm/wasm/hunspell.wasm');
export const { version: VERSION } = readJson(join(CLI, 'package.json'));

function readJson(file) {
  return JSON.parse(readFileSync(file, 'utf8'));
}

/** Runs a program and stops the whole build when it fails. */
export function runOrStop(program, args, options, whatFor) {
  const { status, error } = spawnSync(program, args, { stdio: 'inherit', ...options });
  if (error !== undefined || status !== 0) throw new Error(`${whatFor} failed${error ? `: ${error.message}` : ''}. The messages above say why.`);
}

/** Builds the web app from its source into a folder of our own. */
export function buildWebApp(folder) {
  const vite = join(REPOSITORY, 'node_modules/vite/bin/vite.js');
  runOrStop(process.execPath, [vite, 'build', '--outDir', folder, '--emptyOutDir', '--logLevel', 'warn'], { cwd: join(REPOSITORY, 'apps/web') }, 'Building the web app');
  const names = readdirSync(folder, { recursive: true }).map(String);
  for (const needed of [/^index\.html$/, /\.wasm$/, /\.woff2$/]) {
    if (!names.some((name) => needed.test(name))) throw new Error(`The web app was built without a file like ${needed}. It would not work.`);
  }
}

/** Puts the program and everything it imports into one JavaScript file. */
export async function bundle(entry, outfile, external = []) {
  await build({
    absWorkingDir: REPOSITORY,
    entryPoints: [`apps/cli/src/entries/${entry}`],
    outfile,
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node22',
    external,
    charset: 'utf8',
    legalComments: 'none',
    logLevel: 'warning',
  });
}

/** Packages from elsewhere that end up in the program or the web app, by way of our own packages. */
function foreignPackages() {
  const isOurs = (name) => name.startsWith('@spellseed/');
  const folderOf = (name) => join(REPOSITORY, 'node_modules', name);
  const found = new Set();
  const visit = (name) => {
    if (found.has(name)) return;
    found.add(name);
    Object.keys(readJson(join(folderOf(name), 'package.json')).dependencies ?? {}).forEach(visit);
  };
  visit('@spellseed/web');
  return [...found].filter((name) => !isOurs(name)).sort().map((name) => {
    const { version, license } = readJson(join(folderOf(name), 'package.json'));
    // Hunspell comes under three licences to choose from. We take the MPL.
    const file = ['LICENSE', 'LICENSE.md', 'LICENSE.txt', 'COPYING.MPL'].map((one) => join(folderOf(name), one)).find(existsSync);
    if (file === undefined) throw new Error(`${name} has no licence file, so it cannot be passed on.`);
    return { title: `${name} ${version}`, licence: file.endsWith('COPYING.MPL') ? 'MPL-1.1' : license, text: readFileSync(file, 'utf8') };
  });
}

/** One text with the licences of everything that is not ours. `more` adds sections. */
export function thirdPartyLicences(more = []) {
  const sections = [
    ...foreignPackages(),
    { title: 'Hunspell', licence: 'MPL-1.1', text: `${engineLicenceNotice}\nThe text of the licence is above, under hunspell-wasm.` },
    { title: 'Andika, the typeface of the app', licence: 'OFL-1.1', text: readFileSync(join(REPOSITORY, 'apps/web/public/fonts/OFL.txt'), 'utf8') },
    { title: 'Names of languages, from the Unicode Common Locale Data Repository', licence: 'Unicode-3.0', text: readFileSync(join(REPOSITORY, 'scripts/licences/unicode-3.0.txt'), 'utf8') },
    ...more,
  ];
  const line = '='.repeat(78);
  return [
    'Spellseed contains work by other people. These are their licences.',
    '',
    ...sections.map(({ title, licence }) => `- ${title} (${licence})`),
    '',
    ...sections.flatMap(({ title, licence, text }) => [line, `${title} (${licence})`, line, '', text.replaceAll('\r\n', '\n').trim(), '']),
  ].join('\n');
}
