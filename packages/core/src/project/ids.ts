import { sha256 } from '../text/sha256.ts';

/**
 * Ids of sources and patterns are also the names of their files. To work the same on
 * Windows, macOS and Linux, in git and in a zip, everything but a-z 0-9 _ - is written
 * as %XX, one per UTF-8 byte. That includes capitals: "A" and "a" are one file on Windows.
 */

/** Names Windows keeps for devices, whatever the extension. */
const DEVICE_NAMES = /^(?:con|prn|aux|nul|com\d|lpt\d)$/;

/** Leaves room for the extension within the 255 bytes file systems allow. */
export const MAX_ID_FILE_NAME = 200;

export function fileNameForId(id: string): string {
  let out = '';
  for (const byte of new TextEncoder().encode(id)) {
    const char = String.fromCharCode(byte);
    out += /[a-z0-9_-]/.test(char) ? char : `%${byte.toString(16).toUpperCase().padStart(2, '0')}`;
  }
  return DEVICE_NAMES.test(out) ? `%${out.charCodeAt(0).toString(16).toUpperCase()}${out.slice(1)}` : out;
}

/** The id a file name stands for, or null when no id is written that way. */
export function idFromFileName(name: string): string | null {
  let id: string;
  try {
    id = decodeURIComponent(name);
  } catch {
    return null;
  }
  return id !== '' && fileNameForId(id) === name ? id : null;
}

/** What is wrong with an id, or null. */
export function idProblem(id: string): string | null {
  if (id === '') return 'is empty';
  if (/\p{Surrogate}/u.test(id)) return 'contains a broken character';
  if (fileNameForId(id).length > MAX_ID_FILE_NAME) return 'is too long to be a file name';
  return null;
}

/**
 * A readable id for something called `text` that is not in `taken` yet. Letters without an
 * a-z equivalent are not transliterated; a short hash stands in, so the id is still stable.
 */
export function makeId(text: string, taken: { has(id: string): boolean }): string {
  const plain = text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
  let base = plain.replace(/[^a-z0-9]+/g, '-').slice(0, 40).replace(/^-+|-+$/g, '');
  if (/[^\u0000-\u007f]/.test(plain) || base === '') {
    base = [base, sha256(text).slice(0, 6)].filter((part) => part !== '').join('-');
  }
  let id = base;
  for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;
  return id;
}
