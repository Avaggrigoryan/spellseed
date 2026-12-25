import { closeSync, openSync, rmSync, statSync, writeSync } from 'node:fs';
import { CliError } from '../errors.ts';
import { explainFileError, mayBeLocked } from './errors.ts';
import { pause } from './pause.ts';

/**
 * One command at a time saves a project. While it does, a small file stands next to the project's own ones; whoever
 * wants to save too waits for it to go.
 */

const WAIT = 25;
const LONGEST_WAIT = 20_000;
/** Saving takes seconds at most. A file this old was left behind by a program that was stopped. */
const FORGOTTEN = 60_000;

const code = (error: unknown): string | undefined => (error as NodeJS.ErrnoException).code;

function ageOf(lock: string): number {
  try {
    return Date.now() - statSync(lock).mtimeMs;
  } catch {
    // It has just gone.
    return 0;
  }
}

export function alone<T>(lock: string, shown: string, platform: NodeJS.Platform, action: () => T): T {
  for (let waited = 0; ; waited += WAIT) {
    try {
      const handle = openSync(lock, 'wx');
      writeSync(handle, String(process.pid));
      closeSync(handle);
      break;
    } catch (error) {
      // Windows says EPERM for a moment about a file that is being deleted.
      if (code(error) !== 'EEXIST' && !(mayBeLocked(error, platform) && waited < 1000)) throw explainFileError(error, shown, 'written', platform);
      if (ageOf(lock) > FORGOTTEN) {
        rmSync(lock, { force: true });
        continue;
      }
      if (waited > LONGEST_WAIT) {
        throw new CliError(`Another command has been saving ${shown} for a while, so nothing was changed.`, `Try again. If no other command is running, delete the file ${lock}`);
      }
      pause(WAIT);
    }
  }
  try {
    return action();
  } finally {
    rmSync(lock, { force: true });
  }
}
