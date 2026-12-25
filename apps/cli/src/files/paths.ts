import { readdirSync, statSync, type Stats } from 'node:fs';
import path from 'node:path';
import { compareWords } from '@spellseed/core';
import { UsageError } from '../errors.ts';
import type { Surroundings } from '../surroundings.ts';

export type Place = Pick<Surroundings, 'folder' | 'platform'>;

/** Beyond 260 characters Windows wants paths in their long form, \\?\C:\..., and a project has files further down. */
const LONG_ON_WINDOWS = 180;

/** The full path of what somebody typed, in a form that the file functions accept whatever its length. */
export function locate(typed: string, { folder, platform }: Place): string {
  const full = path.resolve(folder, typed);
  return platform === 'win32' && full.length >= LONG_ON_WINDOWS ? path.toNamespacedPath(full) : full;
}

/** What is there, or null when there is nothing. */
export function look(file: string): Stats | null {
  return statSync(file, { throwIfNoEntry: false }) ?? null;
}

/** Turns "*.txt" into a test for file names. * is any run of characters, ? any single one. */
function matcher(pattern: string, platform: NodeJS.Platform): RegExp {
  const source = [...pattern].map((char) => {
    if (char === '*') return '.*';
    if (char === '?') return '.';
    return char.replace(/[\\^$.*+?()[\]{}|/-]/, '\\$&');
  }).join('');
  return new RegExp(`^${source}$`, platform === 'win32' ? 'iu' : 'u');
}

const hasWildcard = (text: string): boolean => /[*?]/.test(text);

function names(folder: string): string[] {
  try {
    return readdirSync(folder).sort(compareWords);
  } catch {
    return [];
  }
}

function expand(typed: string, place: Place): string[] {
  const parts = typed.split(place.platform === 'win32' ? /[\\/]/ : '/');
  let found = [''];
  parts.forEach((part, index) => {
    const isLast = index === parts.length - 1;
    const joined = (start: string, name: string): string => start + name + (isLast ? '' : path.sep);
    if (!hasWildcard(part)) {
      found = found.map((start) => joined(start, part));
      return;
    }
    const fits = matcher(part, place.platform);
    found = found.flatMap((start) =>
      names(locate(start || '.', place))
        // As in every shell, hidden files have to be asked for.
        .filter((name) => fits.test(name) && (part.startsWith('.') || !name.startsWith('.')))
        .map((name) => joined(start, name)));
  });
  return found.filter((file) => look(locate(file, place)) !== null);
}

/**
 * Puts in what "texts\*.txt" stands for. Shells on Linux do that themselves, those on Windows leave it to the
 * program. A file that really has such a name comes first.
 */
export function expandWildcards(typed: readonly string[], place: Place): string[] {
  return typed.flatMap((item) => {
    if (!hasWildcard(item) || look(locate(item, place)) !== null) return [item];
    const found = expand(item, place);
    if (found.length === 0) throw new UsageError(`No file fits "${item}".`, `Looked in ${place.folder}`);
    return found;
  });
}

/** All files in a folder and the folders in it, hidden ones left out. */
export function filesBelow(folder: string, place: Place): string[] {
  return readdirSync(locate(folder, place), { withFileTypes: true })
    .filter(({ name }) => !name.startsWith('.'))
    .sort((a, b) => compareWords(a.name, b.name))
    .flatMap((entry) => {
      const inside = path.join(folder, entry.name);
      if (entry.isDirectory()) return filesBelow(inside, place);
      return entry.isFile() ? [inside] : [];
    });
}
