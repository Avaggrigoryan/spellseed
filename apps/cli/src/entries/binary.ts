import { createInterface } from 'node:readline/promises';
import { programsInConsole } from '../app/console.bun.ts';
import { isDetached, startedFrom } from '../app/started-from.ts';
import { assetsInArchive } from '../assets.ts';
import { FINE } from '../errors.ts';
import { start } from '../start.ts';
import wasmFile from './hunspell.wasm' with { type: 'file' };
import webArchive from './web.zip' with { type: 'file' };

/** The programs that are a single file, for people who have no Node.js. scripts/build-binaries.mjs makes them. */

const assets = assetsInArchive(webArchive, wasmFile);

async function pressEnter(why: string): Promise<void> {
  const keyboard = createInterface({ input: process.stdin, output: process.stdout });
  await keyboard.question(`\n${why}`);
  keyboard.close();
}

async function startByClick(): Promise<void> {
  await start(['app'], assets);
  // The window would close before anybody could read what went wrong.
  if (process.exitCode !== FINE && process.platform === 'win32') await pressEnter('Press Enter to close this window.');
}

const argv = process.argv.slice(2);
const { platform, env, stdin, stdout } = process;
const from = argv.length > 0 ? 'terminal' : startedFrom({
  platform, env, showsText: stdout.isTTY === true, sharedBy: platform === 'win32' ? programsInConsole() : null, isDetached: isDetached(),
});

if (from === 'desktop') {
  await startByClick();
} else {
  await start(argv, assets);
  if (from === 'unknown' && stdin.isTTY) {
    await pressEnter('Press Enter to open the app, or Ctrl+C to leave.');
    await startByClick();
  }
}
