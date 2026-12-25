import { parentPort, workerData } from 'node:worker_threads';
import { examine, examineReference } from './experiments.ts';
import { languages, references } from './languages.ts';
import type { Task } from './run.ts';

const task = workerData as Task;
const result = task.kind === 'language'
  ? await examine(languages.find(({ tag }) => tag === task.tag)!, task.part)
  : await examineReference(references.find(({ tag }) => tag === task.tag)!);
parentPort!.postMessage(result);
