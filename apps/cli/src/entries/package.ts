#!/usr/bin/env node
import { fileURLToPath } from 'node:url';
import { assetsInFolders } from '../assets.ts';
import { start } from '../start.ts';

/** The npm package, where build.mjs puts everything next to the program. */
await start(process.argv.slice(2), assetsInFolders(
  fileURLToPath(new URL('./web', import.meta.url)),
  fileURLToPath(new URL('./hunspell.wasm', import.meta.url)),
));
