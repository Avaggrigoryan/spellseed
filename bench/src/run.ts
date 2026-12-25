import { Worker } from 'node:worker_threads';
import type { LanguageResult, Part, ReferenceResult } from './experiments.ts';

export type Task = { kind: 'language'; tag: string; part: Part } | { kind: 'reference'; tag: string };
export type TaskResult<T extends Task> = T extends { kind: 'language' } ? LanguageResult : ReferenceResult;

/** Works on several languages at once. The results come in the order of the tasks, whichever is ready first. */
export async function runTasks<T extends Task>(tasks: readonly T[], jobs: number, onDone: (task: T) => void): Promise<TaskResult<T>[]> {
  const results: TaskResult<T>[] = [];
  let next = 0;
  const workThrough = async (): Promise<void> => {
    while (next < tasks.length) {
      const index = next++;
      const task = tasks[index]!;
      results[index] = await inWorker(task);
      onDone(task);
    }
  };
  await Promise.all(Array.from({ length: Math.min(jobs, tasks.length) }, workThrough));
  return results;
}

/** A thread of its own for every task, so that none finds the memory full of what others left behind. */
function inWorker<T extends Task>(task: T): Promise<TaskResult<T>> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./worker.ts', import.meta.url), { workerData: task });
    worker.once('message', resolve);
    worker.once('error', (error: unknown) => reject(new Error(`"${task.tag}" failed: ${error instanceof Error ? error.message : String(error)}`, { cause: error })));
    worker.once('exit', () => reject(new Error(`"${task.tag}" stopped without a result.`)));
  });
}
