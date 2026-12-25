import { readFileSync, readSync } from 'node:fs';
import { explainFileError } from './errors.ts';
import { locate, type Place } from './paths.ts';
import { pause } from './pause.ts';

export function readBytes(typed: string, place: Place): Uint8Array {
  try {
    return readFileSync(locate(typed, place));
  } catch (error) {
    throw explainFileError(error, typed, 'read', place.platform);
  }
}

/** Everything another program pipes in. When it is slow, there may be nothing to read yet, and that is no error. */
export function readPiped(handle: number): Uint8Array {
  const pieces: Uint8Array[] = [];
  const buffer = new Uint8Array(65_536);
  for (;;) {
    try {
      const length = readSync(handle, buffer);
      if (length === 0) return Buffer.concat(pieces);
      pieces.push(buffer.slice(0, length));
    } catch (error) {
      const { code } = error as NodeJS.ErrnoException;
      // How Windows says that the other program has ended.
      if (code === 'EOF' || code === 'EPIPE') return Buffer.concat(pieces);
      if (code !== 'EAGAIN') throw error;
      pause(10);
    }
  }
}
