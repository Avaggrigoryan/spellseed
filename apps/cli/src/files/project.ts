import { existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, rmdirSync } from 'node:fs';
import path from 'node:path';
import {
  isProjectPath, isZip, packProject, projectFromFiles, projectToFiles, ProjectError, unpackProject, ZipError, type Lexicon, type Project,
} from '@spellseed/core';
import { isDeviceName } from '@spellseed/exporters';
import { CliError, UsageError } from '../errors.ts';
import { explainFileError } from './errors.ts';
import { locate, look, type Place } from './paths.ts';
import { alone } from './lock.ts';
import { pause } from './pause.ts';
import { readBytes } from './read.ts';
import { aloneInFolder, changeFiles, finishSaving, writeFileSafely } from './write.ts';

/** A project on the disk: a folder of small files, or all of them in one file. */

const MAIN = 'spellseed.json';
const ONE_FILE = '.spellseed';

export interface OpenProject {
  project: Project;
  /** As it was typed, for messages. */
  name: string;
  file: string;
  isFolder: boolean;
  /** The files that make up the project, as they are on the disk. Empty for a project in one file. */
  files: ReadonlyMap<string, string>;
  /** Everything as it was read, to notice when somebody else saves in the meantime. */
  read: ReadonlyMap<string, string> | Uint8Array;
}

const isOneFile = (name: string): boolean => name.toLowerCase().endsWith(ONE_FILE);

/** What a person may have meant: projects lying around in the current folder. */
function projectsNearby(place: Place): string[] {
  try {
    return readdirSync(place.folder, { withFileTypes: true })
      .filter((entry) => (entry.isDirectory() ? look(path.join(place.folder, entry.name, MAIN)) !== null : isOneFile(entry.name)))
      .map((entry) => entry.name)
      .slice(0, 5);
  } catch {
    return [];
  }
}

function noProject(message: string, place: Place): UsageError {
  const nearby = projectsNearby(place);
  return new UsageError(message, nearby.length > 0
    ? `Projects in this folder: ${nearby.join(', ')}`
    : 'Make one with: spellseed new <folder> --language <tag>');
}

/** The names of all project files in a folder, with / between folder and file. */
function listFiles(folder: string): string[] {
  const inside = (name: string): string[] => (look(path.join(folder, name))?.isDirectory() ? readdirSync(path.join(folder, name)).map((file) => `${name}/${file}`) : []);
  return [...readdirSync(folder), ...inside('patterns'), ...inside('texts')].filter(isProjectPath);
}

/** Different after every save, because saving puts new files in the place of the old ones. */
function stateOf(folder: string): string {
  return listFiles(folder).map((name) => {
    const found = look(path.join(folder, name));
    return `${name} ${found?.ino} ${found?.mtimeMs} ${found?.size}`;
  }).join('\n');
}

const TRIES = 40;

/** Reads the folder as it stood at one moment, also while another command is saving it. */
function readFolder(folder: string, name: string, place: Place): Map<string, string> {
  for (let attempt = 1; ; attempt++) {
    finishSaving(folder, name, place.platform);
    try {
      const before = stateOf(folder);
      const files = readFiles(folder, name, place);
      if (attempt === TRIES || stateOf(folder) === before) return files;
    } catch (error) {
      // Gone since it was listed.
      if (attempt === TRIES || !(error instanceof UsageError)) throw error;
    }
    pause(25);
  }
}

function readFiles(folder: string, name: string, place: Place): Map<string, string> {
  const root = realpathSync(folder) + path.sep;
  const files = new Map<string, string>();
  for (const file of listFiles(folder)) {
    const shown = path.join(name, file);
    try {
      const full = path.join(folder, file);
      if (!look(full)?.isFile()) continue;
      // A project from somebody else could hold a link to a private file and carry it off into the next copy.
      if (!realpathSync(full).startsWith(root)) throw new CliError(`${shown} is a link to a file outside of the project. It was not read.`);
      files.set(file, new TextDecoder('utf-8', { fatal: true }).decode(readFileSync(full)));
    } catch (error) {
      if (error instanceof TypeError) throw new CliError(`${shown} is not UTF-8 text.`, 'Save it again as UTF-8, or take it back from a backup.');
      throw explainFileError(error, shown, 'read', place.platform);
    }
  }
  return files;
}

export function openProject(typed: string, place: Place): OpenProject {
  const name = path.basename(typed) === MAIN ? path.dirname(typed) : typed;
  const file = locate(name, place);
  const found = look(file);
  if (found === null) throw noProject(`There is no project "${name}".`, place);
  try {
    if (found.isDirectory()) {
      if (look(path.join(file, MAIN)) === null) finishSaving(file, name, place.platform);
      if (look(path.join(file, MAIN)) === null) throw noProject(`The folder "${name}" is not a Spellseed project: it has no ${MAIN}.`, place);
      const files = readFolder(file, name, place);
      const project = projectFromFiles(files);
      return { project, name, file, isFolder: true, files: ownFiles(files, project), read: files };
    }
    const bytes = readBytes(name, place);
    if (!isZip(bytes)) throw noProject(`"${name}" is not a Spellseed project.`, place);
    return { project: unpackProject(bytes), name, file, isFolder: false, files: new Map(), read: bytes };
  } catch (error) {
    if (error instanceof ProjectError || error instanceof ZipError) throw new CliError(`The project "${name}" cannot be opened. ${error.message}`);
    throw error;
  }
}

/** Leaves out what only looks like a part of the project, such as a text somebody dropped into the folder "texts". */
function ownFiles(files: ReadonlyMap<string, string>, project: Project): Map<string, string> {
  const sources = project.sources.filter(({ text }) => text !== undefined).map((source) => ({ ...source, shareText: true }));
  const texts = projectToFiles({ ...project, sources, sharedCounts: undefined });
  return new Map([...files].filter(([name]) => !name.startsWith('texts/') || texts.has(name)));
}

/** Writes a project back to where it came from. `lexicon` saves counting its words again. */
export function saveProject(open: OpenProject, place: Place, lexicon?: Lexicon): void {
  const { project, file, name } = open;
  const { platform } = place;
  if (!open.isFolder) {
    const bytes = packProject(project, { lexicon });
    // Behind a link, the file it points to is the one that others replace too.
    const target = existsSync(file) ? realpathSync(file) : file;
    alone(path.join(path.dirname(target), `.${path.basename(target)}.lock`), name, platform, () => {
      if (!isAsRead(open, place)) throw changedMeanwhile(name);
      writeFileSafely(file, bytes, name, platform);
    });
    return;
  }
  const now = projectToFiles(project, { lexicon });
  const changed = new Map([...now].filter(([path, content]) => open.files.get(path) !== content));
  const gone = [...open.files.keys()].filter((path) => !now.has(path));
  if (changed.size === 0 && gone.length === 0) return;
  aloneInFolder(file, name, platform, () => {
    finishSaving(file, name, platform, true);
    if (!isAsRead(open, place)) throw changedMeanwhile(name);
    changeFiles(file, changed, gone, name, platform);
  });
}

/** Saving over somebody else's work would lose it without a word. */
const changedMeanwhile = (name: string): CliError =>
  new CliError(`"${name}" was changed by another program while this command was working. Nothing was saved.`, 'Run the same command again.');

function isAsRead({ file, name, read }: OpenProject, place: Place): boolean {
  if (read instanceof Uint8Array) return existsSync(file) && readFileSync(file).equals(read);
  const now = readFiles(file, name, place);
  return now.size === read.size && [...now].every(([path, content]) => read.get(path) === content);
}

/** Where a project is about to be made. Checked before any work is done. */
export interface NewPlace {
  name: string;
  file: string;
  isFolder: boolean;
}

/** Makes sure that nothing of somebody's gets lost or mixed up when a project is made here. */
export function placeForProject(typed: string, place: Place, { force = false } = {}): NewPlace {
  const file = locate(typed, place);
  const isFolder = !isOneFile(typed);
  if (isDeviceName(path.basename(file))) {
    throw new UsageError(`"${path.basename(file)}" is a name that Windows keeps for itself, so nobody there could open this project.`, 'Choose another name.');
  }
  const found = look(file);
  if (found === null) return { name: typed, file, isFolder };
  if (!isFolder) {
    if (found.isDirectory()) throw new UsageError(`"${typed}" is a folder.`);
    if (!force) throw new UsageError(`"${typed}" exists already.`, 'Choose another name, or add --force to replace it.');
    return { name: typed, file, isFolder };
  }
  if (!found.isDirectory()) throw new UsageError(`"${typed}" is a file, and a folder is needed here.`, `A project in one file has a name that ends in ${ONE_FILE}.`);
  if (look(path.join(file, MAIN)) !== null) throw new UsageError(`There is a project in "${typed}" already.`, `Look at it with: spellseed status ${typed}`);
  // A new git repository has only hidden files, and those are in nobody's way.
  if (readdirSync(file).some((name) => !name.startsWith('.'))) {
    throw new UsageError(`The folder "${typed}" has other files in it.`, 'Choose a new name, or an empty folder.');
  }
  return { name: typed, file, isFolder };
}

/** Writes a new project, whole or not at all. `texts: false` leaves all texts out. */
export function createProjectAt(target: NewPlace, project: Project, place: Place, options: { texts?: boolean; lexicon?: Lexicon } = {}): void {
  const { file, name, isFolder } = target;
  if (!isFolder) {
    writeFileSafely(file, packProject(project, options), name, place.platform);
    return;
  }
  const isNew = look(file) === null;
  const files = projectToFiles(project, options);
  try {
    mkdirSync(file, { recursive: true });
    changeFiles(file, files, [], name, place.platform);
  } catch (error) {
    if (isNew && look(file) !== null) rmdirSync(file);
    throw explainFileError(error, name, 'written', place.platform);
  }
}
