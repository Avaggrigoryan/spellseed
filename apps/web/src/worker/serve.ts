import type { Project } from '@spellseed/core';
import { applyChange } from '../state/change.ts';
import type { Context } from './calls.ts';
import { toWire, type Reply, type Request } from './protocol.ts';
import { createViews } from './view.ts';

type Handler = (context: Context, arg: never) => unknown;

/** Lets messages that have arrived in the meantime be noticed. */
const breathe = () =>
  new Promise<void>((resolve) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => {
      port1.close();
      resolve();
    };
    port2.postMessage(null);
  });

/** Bytes are handed over instead of copied. */
const handedOver = (value: unknown): Transferable[] =>
  value instanceof Uint8Array && value.buffer instanceof ArrayBuffer ? [value.buffer] : [];

/** The worker's side of the conversation: keeps the open project and answers one call after the other. */
export function serve(handlers: Record<string, Handler>, post: (reply: Reply, transfer: Transferable[]) => void) {
  const viewOf = createViews();
  const cancelled = new Set<number>();
  let project: Project | null = null;
  let queue = Promise.resolve();

  const stopIfCancelled = (id: number) => {
    if (cancelled.has(id)) throw new DOMException('Cancelled', 'AbortError');
  };

  async function answer(id: number, name: string, arg: unknown): Promise<void> {
    const context: Context = {
      get project() {
        if (!project) throw new Error('No project is open.');
        return project;
      },
      get view() {
        return viewOf(this.project);
      },
      async progress(done, total) {
        post({ type: 'progress', id, done, total }, []);
        await breathe();
        stopIfCancelled(id);
      },
    };
    try {
      await breathe();
      stopIfCancelled(id);
      post({ type: 'started', id }, []);
      const value = await handlers[name]!(context, arg as never);
      post({ type: 'result', id, value }, handedOver(value));
    } catch (error) {
      post({ type: 'error', id, error: toWire(error) }, []);
    } finally {
      cancelled.delete(id);
    }
  }

  return (request: Request): void => {
    if (request.type === 'cancel') {
      cancelled.add(request.id);
      return;
    }
    queue = queue.then(() => {
      if (request.type === 'open') project = request.project;
      else if (request.type === 'close') project = null;
      else if (request.type === 'change') project = project && applyChange(project, request.change).project;
      else return answer(request.id, request.name, request.arg);
    });
  };
}
