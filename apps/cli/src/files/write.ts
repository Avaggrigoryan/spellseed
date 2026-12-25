import {
  chmodSync, closeSync, existsSync, fsyncSync, mkdirSync, openSync, readFileSync, realpathSync, renameSync, rmSync, writeSync,
} from 'node:fs';
import path from 'node:path';
import { isProjectPath } from '@spellseed/core';
import { CliError } from '../errors.ts';
import { explainFileError, mayBeLocked } from './errors.ts';
import { alone } from './lock.ts';
import { look } from './paths.ts';
import { pause } from './pause.ts';

/**
 * Writing without ever leaving half a file or half a project behind. A single file is written under another
 * name and then renamed, which file systems do in one step. A project folder is many files, so the new ones
 * are collected in a folder of their own first, with a plan of where they belong. Once the plan is there, a
 * save that gets interrupted is finished by whoever opens the project next.
 */

const SAVING = '.spellseed-saving';
const LOCK = '.spellseed-lock';
const PLAN = 'plan.json';

/** Virus scanners and search indexes on Windows hold on to a new file for a moment. */
const TRIES = 10;
const PAUSE = 60;

function patiently(platform: NodeJS.Platform, action: () => void): void {
  for (let attempt = 1; ; attempt++) {
    try {
      return action();
    } catch (error) {
      if (attempt === TRIES || !mayBeLocked(error, platform)) throw error;
      pause(PAUSE);
    }
  }
}

function writeWhole(file: string, content: Uint8Array): void {
  const handle = openSync(file, 'w');
  try {
    for (let at = 0; at < content.length; ) at += writeSync(handle, content, at);
    // Otherwise a power cut could leave the new name with nothing behind it.
    fsyncSync(handle);
  } finally {
    closeSync(handle);
  }
}

function moveInto(from: string, to: string, platform: NodeJS.Platform): void {
  const old = look(to);
  if (old !== null && platform !== 'win32') chmodSync(from, old.mode);
  patiently(platform, () => renameSync(from, to));
}

/** Replaces or creates one file, in one step. `shown` is what to call it in a message. */
export function writeFileSafely(file: string, content: Uint8Array, shown: string, platform: NodeJS.Platform): void {
  // Behind a link, the file it points to is the one to replace.
  const target = existsSync(file) ? realpathSync(file) : file;
  const draft = path.join(path.dirname(target), `.spellseed-${process.pid}.tmp`);
  try {
    mkdirSync(path.dirname(target), { recursive: true });
    writeWhole(draft, content);
    moveInto(draft, target, platform);
  } catch (error) {
    rmSync(draft, { force: true });
    throw explainFileError(error, shown, 'written', platform);
  }
}

interface Plan {
  /** Where the files called 0, 1, 2 ... in the saving folder belong. */
  write: string[];
  remove: string[];
}

function readPlan(saving: string): Plan | null {
  let text: string;
  try {
    text = readFileSync(path.join(saving, PLAN), 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
  const plan = JSON.parse(text) as Plan;
  // The folder may come from somebody else, so the plan must not reach outside of the project.
  if (![...plan.write, ...plan.remove].every(isProjectPath)) throw new CliError(`${path.join(saving, PLAN)} is damaged.`, `Delete the folder ${SAVING}.`);
  return plan;
}

function carryOut(folder: string, plan: Plan, shown: string, platform: NodeJS.Platform): void {
  const saving = path.join(folder, SAVING);
  const each = (name: string, action: (file: string) => void): void => {
    try {
      action(path.join(folder, name));
    } catch (error) {
      throw explainFileError(error, path.join(shown, name), 'written', platform);
    }
  };
  plan.write.forEach((name, i) => {
    const from = path.join(saving, String(i));
    // Moved already, when an interrupted save is being finished.
    if (!existsSync(from)) return;
    each(name, (file) => {
      mkdirSync(path.dirname(file), { recursive: true });
      moveInto(from, file, platform);
    });
  });
  for (const name of plan.remove) each(name, (file) => patiently(platform, () => rmSync(file, { force: true })));
  rmSync(saving, { recursive: true, force: true });
}

/** The only one to save this folder, or to finish what somebody else began to save. */
export const aloneInFolder = <T>(folder: string, shown: string, platform: NodeJS.Platform, action: () => T): T =>
  alone(path.join(folder, LOCK), shown, platform, action);

/** Finishes a save that was interrupted after everything had been written. `isAlone`: nobody else can be saving now. */
export function finishSaving(folder: string, shown: string, platform: NodeJS.Platform, isAlone = false): void {
  const saving = path.join(folder, SAVING);
  if (readPlan(saving) === null) return;
  const finish = (): void => {
    // Looked at once more: perhaps it was no interrupted save but one that was going on.
    const plan = readPlan(saving);
    if (plan !== null) carryOut(folder, plan, shown, platform);
  };
  if (isAlone) finish();
  else aloneInFolder(folder, shown, platform, finish);
}

/** A file that cannot even be read is held by another program, so it was not replaced either. */
function isUnchanged(file: string, content: Uint8Array): boolean {
  try {
    return readFileSync(file).equals(content);
  } catch (error) {
    return (error as NodeJS.ErrnoException).code !== 'ENOENT';
  }
}

/** Writes and removes files of a project folder: all of them or, when that fails, none. */
export function changeFiles(
  folder: string,
  write: ReadonlyMap<string, string>,
  remove: readonly string[],
  shown: string,
  platform: NodeJS.Platform,
): void {
  const saving = path.join(folder, SAVING);
  const plan: Plan = { write: [...write.keys()], remove: [...remove] };
  const before = new Map([...plan.write, ...plan.remove].map((name) => {
    const file = path.join(folder, name);
    return [name, existsSync(file) ? readFileSync(file) : null];
  }));

  try {
    rmSync(saving, { recursive: true, force: true });
    mkdirSync(saving, { recursive: true });
    [...write.values()].forEach((content, i) => writeWhole(path.join(saving, String(i)), new TextEncoder().encode(content)));
    const draft = path.join(saving, `${PLAN}.tmp`);
    writeWhole(draft, new TextEncoder().encode(JSON.stringify(plan)));
    renameSync(draft, path.join(saving, PLAN));
  } catch (error) {
    rmSync(saving, { recursive: true, force: true });
    throw explainFileError(error, shown, 'written', platform);
  }

  try {
    carryOut(folder, plan, shown, platform);
  } catch (error) {
    for (const [name, content] of before) {
      const file = path.join(folder, name);
      if (content === null) rmSync(file, { force: true });
      else if (!isUnchanged(file, content)) writeFileSafely(file, content, path.join(shown, name), platform);
    }
    rmSync(saving, { recursive: true, force: true });
    throw error;
  }
}
