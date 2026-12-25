import { compareWords, mergeProjects, projectFromFiles, projectToFiles, type MergeConflict, type Project } from '@spellseed/core';

/**
 * Merging one file of a project folder, which is all that git hands to a merge program. The file is put into a
 * project with nothing else in it, so that the rules are the same as for whole projects.
 */

const MAIN = 'spellseed.json';
const EMPTY = JSON.stringify({ format: 'spellseed-project', version: '1.0', language: { tag: 'und', name: 'und' } });

export interface MergedFile {
  content: string;
  conflicts: MergeConflict[];
  /** What a person has to look at, besides the conflicts. */
  advice: string[];
}

/** Members name forms by number. So many forms that differ from each other make every number mean something. */
function patternWithForms(count: number): string {
  const ops = Array.from({ length: count }, (_, i) => ({ suf: { add: `-${i}` } }));
  return JSON.stringify({ example: { base: 'und' }, ops });
}

function highestForm(tables: readonly (string | null)[]): number {
  const numbers = tables.flatMap((table) => (table ?? '').split('\n').slice(1).flatMap((line) => (line.split('\t')[2] ?? '').split(',').map(Number)));
  return numbers.reduce((most, number) => (number > most ? number : most), 0);
}

/** True when every form of the pattern has kept its number in the merged one. */
function keepsNumbers(before: Project, after: Project): boolean {
  const [old, merged] = [before.patterns[0]?.ops ?? [], after.patterns[0]?.ops ?? []];
  return old.every((op, i) => JSON.stringify([op.pre, op.suf]) === JSON.stringify([merged[i]?.pre, merged[i]?.suf]));
}

/** `path` is the name of the file inside the project, with /. `base` is null when both sides added the file. */
export function mergeFile(path: string, base: string | null, ours: string, theirs: string): MergedFile {
  if (path === 'report.json') {
    return { content: ours, conflicts: [], advice: ours === theirs ? [] : ['The report card is about one of the two copies. Measure again: spellseed measure'] };
  }
  const beside = new Map<string, string>();
  if (path !== MAIN) beside.set(MAIN, EMPTY);
  if (/^patterns\/.*\.tsv$/.test(path)) beside.set(path.replace(/\.tsv$/, '.json'), patternWithForms(highestForm([base, ours, theirs]) + 1));
  const open = (content: string): Project => projectFromFiles(new Map([...beside, [path, content]]));

  const [a, b] = [open(ours), open(theirs)];
  const { project, conflicts } = mergeProjects(a, b, base === null ? undefined : open(base));
  const isPattern = /^patterns\/.*\.json$/.test(path);
  const advice = isPattern && !(keepsNumbers(a, project) && keepsNumbers(b, project))
    ? [`Both copies taught new forms in ${path}. The column "except" of its table names forms by number, counted from 0. Check it.`]
    : [];
  const content = projectToFiles(project).get(path);
  // Only a table without rows is ever left out.
  return { content: content ?? ours, conflicts, advice };
}

/** One sentence per conflict, saying what the merged project has now. */
export function conflictInWords(conflict: MergeConflict): string {
  switch (conflict.kind) {
    case 'word': {
      const opinions = [conflict.a, conflict.b].map(({ verdict, fix }) => (fix === undefined ? verdict : `${verdict}, should be ${fix}`)).sort(compareWords);
      return `${conflict.word}: one copy says "${opinions[1]}", the other "${opinions[0]}". It is left open, with a note.`;
    }
    case 'member':
      return `${conflict.word}: one copy says it takes the endings of ${conflict.pattern}, the other says it does not. It was taken out there.`;
    case 'setting':
      return `${conflict.path}: both copies changed it. Kept: ${JSON.stringify(conflict.kept)}`;
    case 'source':
      return `Two different texts are called ${conflict.id}. One of them is ${conflict.renamed} now.`;
  }
}
