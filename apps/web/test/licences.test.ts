import { readFile } from 'node:fs/promises';
import { expect, it } from 'vitest';
import { licences } from '../../../scripts/build-licences.ts';
import { PARTS } from '../src/screens/about/parts.ts';

const root = new URL('../../../', import.meta.url);

it('the notices are those of the installed packages. Run scripts/build-licences.ts when this fails', async () => {
  const text = await readFile(new URL('apps/web/public/licences.txt', root), 'utf8');
  expect(text).toBe(await licences());
  for (const { by } of PARTS) for (const name of by.split(', ')) expect(text).toContain(name);
});

it('names every package that goes into the app, with the licence it declares', async () => {
  const declared: Record<string, string> = {
    'MIT License': 'MIT', 'Mozilla Public License 1.1': 'MPL-1.1',
  };
  const packages = { preact: 'Preact', '@preact/signals': 'Preact Signals', fflate: 'fflate', 'hunspell-wasm': 'hunspell-wasm' };
  const used = new Set<string>();
  for (const folder of ['apps/web', 'packages/core', 'packages/engine', 'packages/checker', 'packages/exporters']) {
    const { dependencies = {} } = JSON.parse(await readFile(new URL(`${folder}/package.json`, root), 'utf8')) as { dependencies?: Record<string, string> };
    for (const name of Object.keys(dependencies)) if (!name.startsWith('@spellseed/')) used.add(name);
  }
  expect([...used].sort()).toEqual(Object.keys(packages).sort());
  for (const [name, shown] of Object.entries(packages)) {
    const { license } = JSON.parse(await readFile(new URL(`node_modules/${name}/package.json`, root), 'utf8')) as { license: string };
    expect(license).toContain(declared[PARTS.find((part) => part.name === shown)!.licence]);
  }
});
