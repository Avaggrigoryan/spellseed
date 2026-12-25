/**
 * Makes the npm package "spellseed": dist/ with the program in one file, the web app, Hunspell, the guide and
 * the licences of other people's work. Try it with: npm pack -w spellseed
 *
 *     node apps/cli/build.mjs
 */
import { copyFileSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { bundle, buildWebApp, CLI, REPOSITORY, thirdPartyLicences, WASM } from './build/parts.mjs';

const dist = join(CLI, 'dist');
rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });

buildWebApp(join(dist, 'web'));
await bundle('package.ts', join(dist, 'spellseed.js'));
copyFileSync(WASM, join(dist, 'hunspell.wasm'));
copyFileSync(join(REPOSITORY, 'docs/CLI.md'), join(dist, 'CLI.md'));
writeFileSync(join(dist, 'THIRD-PARTY-LICENCES.txt'), thirdPartyLicences());
console.log(`Wrote ${dist}`);
