import path from 'node:path';
import { isProjectPath, mergeProjects, openDifferences, ProjectError, type MergeConflict, type Project } from '@spellseed/core';
import type { Arguments, Command, Outcome } from '../command.ts';
import { CliError, FINE, PROBLEM_FOUND, UsageError } from '../errors.ts';
import { locate, look } from '../files/paths.ts';
import { createProjectAt, openProject, placeForProject, saveProject } from '../files/project.ts';
import { readBytes } from '../files/read.ts';
import { writeFileSafely } from '../files/write.ts';
import { conflictInWords, mergeFile, type MergedFile } from '../project/merge-file.ts';
import type { Surroundings } from '../surroundings.ts';
import { count, harmless, number, quoted, type Terminal } from '../terminal.ts';

interface Sides<T> {
  base: T | undefined;
  ours: T;
  theirs: T;
}

function sidesOf({ rest }: Arguments): Sides<string> {
  return rest.length === 2
    ? { base: undefined, ours: rest[0]!, theirs: rest[1]! }
    : { base: rest[0]!, ours: rest[1]!, theirs: rest[2]! };
}

function printConflicts(terminal: Terminal, conflicts: readonly MergeConflict[], advice: readonly string[]): void {
  if (conflicts.length > 0) {
    terminal.line();
    terminal.heading(`The two copies disagree ${conflicts.length === 1 ? 'once' : `${number(conflicts.length)} times`}`);
    for (const conflict of conflicts) terminal.text(harmless(conflictInWords(conflict)), 2, 4);
  }
  for (const line of advice) {
    terminal.line();
    terminal.text(harmless(line));
  }
}

function complaint(error: unknown): unknown {
  if (!(error instanceof ProjectError)) return error;
  return new CliError(`These copies cannot be merged. ${error.message}`);
}

/** Two copies of a whole project, folders or files. */
function mergeWhole(names: Sides<string>, args: Arguments, around: Surroundings): Outcome {
  // Git hands over an empty file when both sides added the project.
  const hasBase = names.base !== undefined && look(locate(names.base, around))?.size !== 0;
  const base = hasBase ? openProject(names.base!, around).project : undefined;
  const ours = openProject(names.ours, around);
  const theirs = openProject(names.theirs, around);
  const out = args.text('out') ?? names.ours;
  const isOurs = locate(out, around) === ours.file;
  const target = isOurs ? null : placeForProject(out, around, { force: args.has('force') });

  let merged: { project: Project; conflicts: MergeConflict[] };
  try {
    merged = mergeProjects(ours.project, theirs.project, base, args.has('path') ? {} : { b: path.basename(names.theirs) });
  } catch (error) {
    throw complaint(error);
  }
  const { project, conflicts } = merged;
  if (target === null) saveProject({ ...ours, project }, around);
  else createProjectAt(target, project, around);

  const before = { words: ours.project.decisions.size, endings: ours.project.patterns.length, texts: ours.project.sources.length };
  const now = { words: project.decisions.size, endings: project.patterns.length, texts: project.sources.length };
  const toSettle = openDifferences(project).length;
  // Git calls the file by a name that is gone in a moment.
  const shown = args.text('path') ?? out;
  return {
    exitCode: conflicts.length > 0 ? PROBLEM_FOUND : FINE,
    data: { out, conflicts, before, now, toSettle },
    print(terminal) {
      terminal.line(args.has('path') ? `Merged ${shown}` : `Merged ${names.theirs} into ${out}`);
      terminal.table([
        [number(now.words), `answers about words, before ${number(before.words)}`],
        [number(now.endings), `words with endings taught, before ${number(before.endings)}`],
        [number(now.texts), `texts, before ${number(before.texts)}`],
      ], [{ right: true }]);
      printConflicts(terminal, conflicts, []);
      if (toSettle > 0) {
        terminal.line();
        terminal.line(`${count(toSettle, 'question')} to settle:`);
        terminal.line(`  spellseed settle ${quoted(shown)}`);
      }
      if (base === undefined) {
        terminal.line();
        terminal.text('There was no common version to compare with, so nothing that only one copy has was taken out.');
      }
    },
  };
}

/** One file of a project folder, on behalf of git. */
function mergeOne(names: Sides<string>, name: string, args: Arguments, around: Surroundings): Outcome {
  const read = (file: string): string => {
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(readBytes(file, around));
    } catch (error) {
      throw error instanceof TypeError ? new CliError(`${file} is not UTF-8 text.`) : error;
    }
  };
  const base = names.base === undefined ? '' : read(names.base);
  let merged: MergedFile;
  try {
    merged = mergeFile(name, base === '' ? null : base, read(names.ours), read(names.theirs));
  } catch (error) {
    throw complaint(error);
  }
  const out = args.text('out') ?? names.ours;
  writeFileSafely(locate(out, around), new TextEncoder().encode(merged.content), out, around.platform);
  const { conflicts, advice } = merged;
  const needsPerson = conflicts.length > 0 || (advice.length > 0 && name !== 'report.json');
  return {
    exitCode: needsPerson ? PROBLEM_FOUND : FINE,
    data: { out, path: name, conflicts, advice },
    print(terminal) {
      terminal.line(`Merged ${name}${conflicts.length > 0 ? `, ${count(conflicts.length, 'conflict')}` : ''}`);
      printConflicts(terminal, conflicts, advice);
    },
  };
}

/** "dictionaries/welsh/patterns/llyfr.tsv" is "patterns/llyfr.tsv" in its project. */
function nameInProject(typed: string): string {
  const parts = typed.split(/[\\/]/);
  const [short, long] = [parts.slice(-1).join('/'), parts.slice(-2).join('/')];
  const name = [long, short].find(isProjectPath);
  if (name === undefined) throw new UsageError(`"${typed}" is not a file of a Spellseed project.`);
  return name;
}

export const mergeCommand: Command = {
  name: 'merge',
  usage: '[<base>] <ours> <theirs>',
  summary: "Bring a colleague's copy of a project into yours.",
  about: [
    'Takes over the texts, answers and endings that the other copy has. The result goes into <ours>, unless you name another place with --out.',
    'Without <base> nothing gets lost that either copy has. With <base>, the last version that both copies had in common, things that were taken out in one copy stay out.',
    'Where one copy says yes to a word and the other no, the question is left open with both answers, and the command ends with exit code 1. Everything else is merged all the same. Then settle what is open with: spellseed settle <project>',
    'With --path it merges a single file of a project folder. That is how git uses it: docs/CLI.md has the setup for teams.',
  ],
  options: [
    { name: 'out', value: '<project>', about: 'Write the result here, and leave <ours> as it is.' },
    { name: 'force', about: 'Replace a .spellseed file at --out.' },
    { name: 'path', value: '<file>', about: 'The three are copies of this one file of a project, such as words.tsv.' },
  ],
  examples: [
    { line: 'spellseed merge welsh welsh-from-mair.spellseed', about: "Mair sent her copy. Put her work into yours." },
    { line: 'spellseed merge last-week.spellseed mine.spellseed hers.spellseed --out together.spellseed', about: 'Both started from the version of last week.' },
  ],
  takes: { atLeast: 2, atMost: 3 },

  run(args, around) {
    const names = sidesOf(args);
    const file = args.text('path');
    // Git gives names like .merge_file_a1b2c3, so what the files are has to be seen from the path.
    if (file === undefined || path.extname(file).toLowerCase() === '.spellseed') return mergeWhole(names, args, around);
    return mergeOne(names, nameInProject(file), args, around);
  },
};
