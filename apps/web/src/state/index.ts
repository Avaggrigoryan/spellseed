import { loadLettersOf } from '../typeface.ts';
import { WorkerClient } from '../worker/client.ts';
import { browserClaims } from './claims.ts';
import { live } from './live.ts';
import { browserStorage } from './storage.ts';
import { ProjectStore } from './store.ts';

export { live, useLive } from './live.ts';
export type { ProjectChange } from './change.ts';
export type { ChangeLabel } from './store.ts';
export type { ProjectSummary } from './storage.ts';

/** Runs the heavy work. What it can do is listed in worker/calls.ts. */
export const worker = new WorkerClient(
  () => new Worker(new URL('../worker/worker.ts', import.meta.url), { type: 'module', name: 'spellseed' }),
);

/** The open project. */
export const store = new ProjectStore({
  storage: await browserStorage(),
  worker,
  claims: browserClaims(),
  prepare: loadLettersOf,
  now: () => Date.now(),
  newId: () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (byte) => byte.toString(16).padStart(2, '0')).join(''),
});

/** Word counts and coverage of the open project, always up to date. */
export const overview = live(
  () => store.project.value,
  () => worker.call('overview'),
);
