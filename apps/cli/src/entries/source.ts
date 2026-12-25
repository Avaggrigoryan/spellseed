import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { assetsInFolders } from '../assets.ts';
import { start } from '../start.ts';

/** Runs the command line from a copy of the repository: node apps/cli/src/entries/source.ts */
await start(process.argv.slice(2), assetsInFolders(
  fileURLToPath(new URL('../../../web/dist', import.meta.url)),
  createRequire(import.meta.url).resolve('hunspell-wasm/wasm/hunspell.wasm'),
));
