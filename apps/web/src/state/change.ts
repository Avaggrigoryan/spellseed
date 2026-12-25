import type { Decision, Project } from '@spellseed/core';

/**
 * One step of work. The same object is applied to the project on the screen, sent to the worker's copy,
 * written to the browser's storage and, turned around, kept for undo.
 *
 * Texts and lists are replaced as a whole and share everything that did not change. Decisions are the one
 * part that is large and changes all the time, so only the changed ones travel.
 */
export interface ProjectChange {
  set?: Partial<Omit<Project, 'decisions' | 'format' | 'version'>>;
  /** null removes the decision. */
  decisions?: [word: string, decision: Decision | null][];
}

/** A report describes the project it was measured on. These parts can change without making it untrue. */
const KEEPS_REPORT = new Set(['report', 'info', 'differences']);

/** Returns the changed project and the change that takes it back. The given project stays as it was. */
export function applyChange(project: Project, change: ProjectChange): { project: Project; inverse: ProjectChange } {
  const next = { ...project };
  const inverse: ProjectChange = {};

  const set: Partial<Project> = { ...change.set };
  const outdated = Boolean(change.decisions?.length) || Object.keys(set).some((key) => !KEEPS_REPORT.has(key));
  if (outdated && project.report && !('report' in set)) set.report = undefined;

  if (Object.keys(set).length > 0) {
    inverse.set = Object.fromEntries(Object.keys(set).map((key) => [key, project[key as keyof Project]]));
    Object.assign(next, set);
  }

  if (change.decisions?.length) {
    // A new map each time: what is derived from it can then tell by identity that it has changed.
    const decisions = new Map(project.decisions);
    const before = new Map<string, Decision | null>();
    for (const [word, decision] of change.decisions) {
      if (!before.has(word)) before.set(word, project.decisions.get(word) ?? null);
      if (decision) decisions.set(word, decision);
      else decisions.delete(word);
    }
    next.decisions = decisions;
    inverse.decisions = [...before];
  }
  return { project: next, inverse };
}

const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);

/** The change that turns one project into the other. */
export function changeBetween(before: Project, after: Project): ProjectChange {
  const { format, version, decisions, ...rest } = after;
  // Both sets of keys: a part that is gone has to go.
  const keys = [...new Set([...Object.keys(before), ...Object.keys(rest)])].filter((key) => !['format', 'version', 'decisions'].includes(key)) as (keyof typeof rest)[];
  const set = Object.fromEntries(keys.filter((key) => !same(before[key], rest[key])).map((key) => [key, rest[key]]));
  const words = new Set([...before.decisions.keys(), ...decisions.keys()]);
  return {
    set,
    decisions: [...words]
      .filter((word) => !same(before.decisions.get(word), decisions.get(word)))
      .map((word) => [word, decisions.get(word) ?? null]),
  };
}
