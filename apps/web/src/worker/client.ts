import type { Project } from '@spellseed/core';
import type { ProjectChange } from '../state/change.ts';
import { applyChange } from '../state/change.ts';
import type { CallArg, CallName, CallResult } from './calls.ts';
import { WorkerError, type Reply, type Request } from './protocol.ts';

export interface CallOptions {
  /** Aborting rejects the call at once with an "AbortError". */
  signal?: AbortSignal;
  onProgress?: (done: number, total: number) => void;
}

interface Pending {
  request: Extract<Request, { type: 'call' }>;
  /** The one that was open when the call was made. */
  project: Project | null;
  onProgress: CallOptions['onProgress'];
  started: boolean;
  /** The page no longer waits, but the worker may still be busy with it. */
  abandoned: boolean;
  resolve(value: unknown): void;
  reject(error: unknown): void;
}

/** What we need of a Worker, so that tests can do without one. */
export interface WorkerLike {
  postMessage(message: Request, transfer?: Transferable[]): void;
  terminate(): void;
  onmessage: ((event: MessageEvent<Reply>) => void) | null;
  onerror: ((event: ErrorEvent) => void) | null;
}

/** How long an abandoned call may block the ones behind it before the worker is replaced. */
const PATIENCE = 1000;

/**
 * The page's side. Holds a reference to the open project too: when the worker crashes or has to be
 * replaced, a new one gets the calls still waiting, each with the project it was made for, and nobody notices.
 */
export class WorkerClient {
  #create: () => WorkerLike;
  #worker: WorkerLike | null = null;
  #project: Project | null = null;
  #pending = new Map<number, Pending>();
  #nextId = 1;

  constructor(create: () => WorkerLike) {
    this.#create = create;
  }

  open(project: Project): void {
    this.#project = project;
    this.#post({ type: 'open', project });
  }

  change(change: ProjectChange): void {
    if (!this.#project) return;
    this.#project = applyChange(this.#project, change).project;
    this.#post({ type: 'change', change });
  }

  close(): void {
    this.#project = null;
    this.#post({ type: 'close' });
  }

  /** Runs one of the functions in calls.ts on the project as it is now. */
  call<Name extends CallName>(
    name: Name,
    ...[arg, options = {}]: undefined extends CallArg<Name>
      ? [arg?: CallArg<Name>, options?: CallOptions]
      : [arg: CallArg<Name>, options?: CallOptions]
  ): Promise<CallResult<Name>> {
    const { signal, onProgress } = options;
    return new Promise((resolve, reject) => {
      if (signal?.aborted) return reject(signal.reason);
      const id = this.#nextId++;
      const request = { type: 'call' as const, id, name, arg };
      const abort = () => this.#abandon(id, signal!.reason);
      const done = () => signal?.removeEventListener('abort', abort);
      this.#pending.set(id, {
        request,
        project: this.#project,
        onProgress,
        started: false,
        abandoned: false,
        resolve: (value) => (done(), resolve(value as CallResult<Name>)),
        reject: (error) => (done(), reject(error)),
      });
      signal?.addEventListener('abort', abort);
      try {
        this.#post(request);
      } catch (error) {
        // The argument cannot be copied. A mistake in the program, but the caller should hear of it.
        this.#pending.delete(id);
        done();
        reject(error);
      }
    });
  }

  #post(request: Request): void {
    this.#ensure().postMessage(request);
  }

  #ensure(): WorkerLike {
    if (this.#worker) return this.#worker;
    const worker = this.#create();
    worker.onmessage = (event) => this.#receive(event.data);
    worker.onerror = (event) => this.#crashed(event.message);
    this.#worker = worker;
    return worker;
  }

  #receive(reply: Reply): void {
    const pending = this.#pending.get(reply.id);
    if (!pending) return;
    if (reply.type === 'started') pending.started = true;
    else if (reply.type === 'progress') {
      if (!pending.abandoned) pending.onProgress?.(reply.done, reply.total);
    } else {
      this.#pending.delete(reply.id);
      if (pending.abandoned) return;
      if (reply.type === 'result') pending.resolve(reply.value);
      else pending.reject(new WorkerError(reply.error));
    }
  }

  #abandon(id: number, reason: unknown): void {
    const pending = this.#pending.get(id);
    if (!pending || pending.abandoned) return;
    pending.abandoned = true;
    pending.reject(reason);
    this.#post({ type: 'cancel', id });
    // Code that computes without a pause cannot hear "cancel". If others wait for it, start afresh.
    setTimeout(() => {
      const waiting = [...this.#pending.values()].some((other) => !other.abandoned);
      if (this.#pending.get(id)?.started && waiting) this.#restart();
    }, PATIENCE);
  }

  #restart(): void {
    this.#worker?.terminate();
    this.#worker = null;
    const waiting = [...this.#pending.values()].filter((pending) => !pending.abandoned);
    this.#pending.clear();
    let open: Project | null = null;
    const turnTo = (project: Project | null) => {
      if (project !== open) this.#post(project ? { type: 'open', project } : { type: 'close' });
      open = project;
    };
    for (const pending of waiting) {
      pending.started = false;
      this.#pending.set(pending.request.id, pending);
      // By now another one may be open, or none.
      turnTo(pending.project);
      this.#post(pending.request);
    }
    turnTo(this.#project);
  }

  /** The worker itself fell over, for lack of memory for example. Its calls fail, the next ones get a new one. */
  #crashed(message: string): void {
    const failed = [...this.#pending.values()].filter((pending) => !pending.abandoned);
    this.#pending.clear();
    this.#restart();
    const error = new WorkerError({ name: 'WorkerError', message: message || 'The background program stopped.' });
    for (const pending of failed) pending.reject(error);
  }
}
