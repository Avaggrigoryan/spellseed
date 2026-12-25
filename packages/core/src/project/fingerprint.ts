import { compareWords } from '../util.ts';

/** Text that is equal exactly for equal values, whatever order their keys are in. */
export function fingerprint(value: unknown): string {
  return JSON.stringify(value, (_, v: unknown) =>
    typeof v === 'object' && v !== null && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([x], [y]) => compareWords(x, y)))
      : v,
  ) ?? '';
}

/** Of two values the one that sorts later; arbitrary, but the same for everyone. */
export const later = <T>(x: T, y: T): T => (compareWords(fingerprint(x), fingerprint(y)) >= 0 ? x : y);
