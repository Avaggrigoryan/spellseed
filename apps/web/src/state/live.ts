import { batch, computed, effect, signal, type ReadonlySignal } from '@preact/signals';
import { useEffect, useMemo } from 'preact/hooks';

export interface Live<T> {
  /** The last answer. Stays while a newer one is being worked out, so nothing flickers. */
  readonly value: ReadonlySignal<T | undefined>;
  readonly busy: ReadonlySignal<boolean>;
  readonly error: ReadonlySignal<Error | null>;
  /** Whether `value` stays as it is until something changes. Knows inside a batch, where `busy` does not yet. */
  isLatest(): boolean;
}

/**
 * An answer that follows its question. `ask` reads signals and returns what the question is about, or null
 * for "nothing to ask". Whenever one of those signals changes, `answer` runs again. While it runs, further
 * changes only lead to one more run at the end: typing quickly never piles up work.
 */
export function live<Q, T>(ask: () => Q | null, answer: (question: Q) => Promise<T>): Live<T> & { stop(): void } {
  const value = signal<T | undefined>(undefined);
  const busy = signal(false);
  const error = signal<Error | null>(null);
  // Compared by identity: a new object is a new question.
  const question = computed(() => ({ about: ask() }));
  let answered: object | undefined;
  let running = false;
  let stopped = false;

  const run = async () => {
    running = true;
    let asked;
    do {
      asked = question.peek();
      if (asked.about === null) {
        answered = asked;
        batch(() => {
          value.value = undefined;
          error.value = null;
        });
        continue;
      }
      busy.value = true;
      try {
        const next = await answer(asked.about);
        if (stopped) break;
        answered = asked;
        batch(() => {
          value.value = next;
          error.value = null;
        });
      } catch (reason) {
        if (stopped) break;
        answered = asked;
        error.value = reason instanceof Error ? reason : new Error(String(reason));
      }
    } while (question.peek() !== asked);
    busy.value = false;
    running = false;
  };

  const stop = effect(() => {
    void question.value;
    if (!running) void run();
  });
  return {
    value,
    busy,
    error,
    isLatest: () => question.peek() === answered,
    stop() {
      stopped = true;
      stop();
    },
  };
}

/** `live` for a component: starts with it and ends with it. Both functions may only read signals and constants. */
export function useLive<Q, T>(ask: () => Q | null, answer: (question: Q) => Promise<T>): Live<T> {
  const current = useMemo(() => live(ask, answer), []);
  useEffect(() => current.stop, []);
  return current;
}
