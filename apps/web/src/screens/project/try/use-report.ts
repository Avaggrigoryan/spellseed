import { useSignal } from '@preact/signals';
import type { Project, ReportCard } from '@spellseed/core';
import { useEffect, useRef } from 'preact/hooks';
import { errorText } from '../../../state/errors.ts';
import { store, worker } from '../../../state/index.ts';

/** By project: the last report, which stays on the screen after a change has made it untrue, and the one before it. */
const kept = new Map<string, { report: ReportCard; previous: ReportCard | null }>();

export interface Measurement {
  /** null before the first one, and when there is nothing to measure with. */
  report: ReportCard | null;
  /** The one that was shown before this one. */
  previous: ReportCard | null;
  /** False when something has changed since the report was made. */
  isCurrent: boolean;
  /** 0 to 1 while it is being measured. */
  progress: number | null;
  /** The project has no running text here, only words. */
  hasNoText: boolean;
  failure: string | null;
  measure: () => void;
}

/**
 * The report card of the open project. A missing one is made when the screen opens; `always` makes one after every
 * change as well. It is stored with the project until something changes.
 */
export function useReport(project: Project, { always = false } = {}): Measurement {
  const { id } = store.summary.value!;
  // Without a report, one is made as soon as the screen is there.
  const progress = useSignal<number | null>(project.report ? null : 0);
  const failure = useSignal<string | null>(null);
  const hasNoText = useSignal(false);
  const running = useRef<AbortController | null>(null);

  const { report } = project;
  const last = kept.get(id);
  if (report && report !== last?.report) {
    // The same numbers in a new object come from opening the project again.
    const isNews = last && last.report.running.value !== report.running.value;
    kept.set(id, { report, previous: isNews ? last.report : (last?.previous ?? null) });
  }

  const measure = async () => {
    running.current?.abort();
    const { signal } = (running.current = new AbortController());
    const measured = store.project.value;
    progress.value = 0;
    failure.value = null;
    try {
      const made = await worker.call('measure', undefined, { signal, onProgress: (done, total) => (progress.value = done / total) });
      if (signal.aborted) return;
      // Something changed while it was being made, so it was untrue from the start.
      if (store.project.value !== measured) return void measure();
      hasNoText.value = made === null;
      if (made) store.keepReport(made);
    } catch (error) {
      if (signal.aborted) return;
      failure.value = errorText(error);
    }
    progress.value = null;
  };

  useEffect(() => {
    if (!report) void measure();
  }, always ? [project] : []);
  useEffect(() => () => running.current?.abort(), []);

  return {
    report: kept.get(id)?.report ?? null,
    previous: kept.get(id)?.previous ?? null,
    isCurrent: Boolean(report),
    progress: progress.value,
    hasNoText: hasNoText.value,
    failure: failure.value,
    measure: () => void measure(),
  };
}
