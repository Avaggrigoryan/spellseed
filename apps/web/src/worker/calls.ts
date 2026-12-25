import { exampleProject, packProject, unpackProject, type Project } from '@spellseed/core';
import { endingCalls } from './calls/endings.ts';
import { homeCalls } from './calls/home.ts';
import { repairCalls } from './calls/repair.ts';
import { textCalls } from './calls/texts.ts';
import { tryCalls } from './calls/try.ts';
import { wordCalls } from './calls/words.ts';
import type { CallTable } from './context.ts';
import { mergeFile } from './merge.ts';
import { overview } from './overview.ts';
import { pageAt } from './passage.ts';

/**
 * Everything the worker can do for the page. To add something, add a line to the file of its place in calls/; the page then calls
 * `worker.call('name', argument)`, typed from this table. Argument and result are copied, so send numbers
 * and slices, not the whole word list.
 */
export const calls = {
  overview: ({ view }) => overview(view),
  page: ({ project, view }, { at, word }: { at: number; word?: string | null }) => pageAt(project, view, at, word),
  example: () => exampleProject(),
  /** The open project, or another one that is handed over. */
  pack: (context, other?: { project: Project }) => packProject(other?.project ?? context.project),
  unpack: (_, { bytes }: { bytes: Uint8Array }) => unpackProject(bytes),
  merge: ({ project }, { bytes, name }: { bytes: Uint8Array; name: string }) => mergeFile(project, bytes, name),
  ...textCalls,
  ...wordCalls,
  ...endingCalls,
  ...tryCalls,
  ...homeCalls,
  ...repairCalls,
} satisfies CallTable;

export type { Context } from './context.ts';

export type Calls = typeof calls;
export type CallName = keyof Calls;
/** undefined for calls without an argument. */
export type CallArg<Name extends CallName> = Parameters<Calls[Name]>[1];
export type CallResult<Name extends CallName> = Awaited<ReturnType<Calls[Name]>>;
