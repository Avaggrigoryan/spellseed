import { readFileSync } from 'node:fs';
import { explainFileError } from './errors.ts';
import { locate, type Place } from './paths.ts';

export function readBytes(typed: string, place: Place): Uint8Array {
  try {
    return readFileSync(locate(typed, place));
  } catch (error) {
    throw explainFileError(error, typed, 'read', place.platform);
  }
}
