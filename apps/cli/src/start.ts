import { readFileSync } from 'node:fs';
import type { Assets } from './assets.ts';
import { UsageError } from './errors.ts';
import { run } from './program.ts';
import type { Surroundings } from './surroundings.ts';

function readInput(): Uint8Array {
  if (process.stdin.isTTY) throw new UsageError('Nothing is piped in.', 'Name a file instead of -, or put another program in front: other-program | spellseed ...');
  return readFileSync(0);
}

/** Lets "spellseed words ... | head" end quietly: nobody reads the rest. */
function endWhenNobodyListens(stream: NodeJS.WriteStream): void {
  stream.on('error', (error: NodeJS.ErrnoException) => {
    if (error.code !== 'EPIPE') throw error;
    process.exit();
  });
}

export function realSurroundings(assets: Assets): Surroundings {
  const { stdout: out, stderr: err, env, platform } = process;
  return { out, err, input: readInput, env, platform, folder: process.cwd(), assets };
}

/** Runs what was typed. Without process.exit, so that everything written still gets out. */
export async function start(argv: readonly string[], assets: Assets): Promise<void> {
  endWhenNobodyListens(process.stdout);
  endWhenNobodyListens(process.stderr);
  process.exitCode = await run(argv, realSurroundings(assets));
}
