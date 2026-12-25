/**
 * Builds apps/web/public/licences.txt: the notices that have to go along with the parts of other people in the web app.
 *
 *     node scripts/build-licences.ts
 *
 * They come word for word from the installed packages. Run it again after changing a package.
 */
import { readFile, writeFile } from 'node:fs/promises';
import { engineLicenceNotice } from '../packages/engine/src/licence.ts';

const root = new URL('../', import.meta.url);
const read = async (path: string) => (await readFile(new URL(path, root), 'utf8')).replace(/\r\n/g, '\n').trim();

const PACKAGES = ['preact', '@preact/signals', '@preact/signals-core', 'fflate'];

export async function licences(): Promise<string> {
  const parts: [name: string, text: string][] = [
    ['Spellseed', 'Spellseed is free software under the Apache License 2.0, https://www.apache.org/licenses/LICENSE-2.0\nThe parts below belong to other people and come with these notices.'],
    ...(await Promise.all(PACKAGES.map(async (name) => [name, await read(`node_modules/${name}/LICENSE`)] as [string, string]))),
    ['Andika', await read('apps/web/public/fonts/OFL.txt')],
    ['Names of languages: Unicode Common Locale Data Repository', await read('scripts/licences/unicode-3.0.txt')],
    ['Hunspell', `${engineLicenceNotice.trim()}\n\n${await read('node_modules/hunspell-wasm/COPYING.MPL')}`],
  ];
  return parts.map(([name, text]) => `${'='.repeat(78)}\n${name}\n${'='.repeat(78)}\n\n${text}\n`).join('\n');
}

if (import.meta.main) await writeFile(new URL('apps/web/public/licences.txt', root), await licences());
