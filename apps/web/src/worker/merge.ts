import { mergeProjects, unpackProject, type Project } from '@spellseed/core';
import { changeBetween, type ProjectChange } from '../state/change.ts';

export type Merged =
  /** The change to make to the open project, and how many things the two people see differently. */
  | { change: ProjectChange; conflicts: number }
  /** The file belongs to another language, called this. */
  | { otherLanguage: string };

/** Works out what a colleague's copy adds to the open project. */
export function mergeFile(project: Project, bytes: Uint8Array, name: string): Merged {
  const theirs = unpackProject(bytes);
  if (theirs.language.tag !== project.language.tag) return { otherLanguage: theirs.language.name };
  const { project: merged, conflicts } = mergeProjects(project, theirs, undefined, { b: name });
  return { change: changeBetween(project, merged), conflicts: conflicts.length };
}
