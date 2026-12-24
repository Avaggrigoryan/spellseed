import type { Project } from '@spellseed/core';
import type { View } from './view.ts';

/** What every call gets besides its argument. */
export interface Context {
  /** The open project, as it was when the call was made. Throws when none is open. */
  readonly project: Project;
  /** What is worked out from it: word list, states, … Remembered between calls. */
  readonly view: View;
  /** Reports how far a long call has come, and lets a waiting "cancel" through. Await it now and then. */
  progress(done: number, total: number): Promise<void>;
}

/** The shape of a table of calls. */
export type CallTable = Record<string, (context: Context, arg: never) => unknown>;
