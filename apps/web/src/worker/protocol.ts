import type { Project } from '@spellseed/core';
import type { ProjectChange } from '../state/change.ts';
import type { CallName } from './calls.ts';

/** Page to worker. They are handled strictly in this order, except "cancel", which jumps the queue. */
export type Request =
  | { type: 'open'; project: Project }
  | { type: 'change'; change: ProjectChange }
  | { type: 'close' }
  | { type: 'call'; id: number; name: CallName; arg: unknown }
  | { type: 'cancel'; id: number };

/** Worker to page. Every call gets "started" and then either "result" or "error". */
export type Reply =
  | { type: 'started'; id: number }
  | { type: 'progress'; id: number; done: number; total: number }
  | { type: 'result'; id: number; value: unknown }
  | { type: 'error'; id: number; error: WireError };

export interface WireError {
  name: string;
  message: string;
  /** From ProjectError and its like: lets the interface say it in the user's language. */
  code?: string;
  path?: string;
  line?: number;
}

/** What a failed call rejects with on the page. */
export class WorkerError extends Error {
  readonly code: string | undefined;
  readonly path: string | undefined;
  readonly line: number | undefined;
  constructor({ name, message, code, path, line }: WireError) {
    super(message);
    this.name = name;
    this.code = code;
    this.path = path;
    this.line = line;
  }
}

export function toWire(error: unknown): WireError {
  if (!(error instanceof Error)) return { name: 'Error', message: String(error) };
  const { code, path, line } = error as Error & Partial<WireError>;
  return { name: error.name, message: error.message, ...(code && { code }), ...(path && { path }), ...(line && { line }) };
}
