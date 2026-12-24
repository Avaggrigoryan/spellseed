/**
 * Shares are kept to four digits. More would be noise, and the last digits of a logarithm may differ
 * between engines, which must not show in a saved report.
 */
export function share(value: number): number {
  return Math.round(value * 1e4) / 1e4;
}

/** Correct words underlined on a page of 250 words, to one digit after the point. */
export function falseAlarms(running: number): number {
  return Math.round((1 - running) * 2500) / 10;
}

export function mean(values: readonly number[]): number {
  return values.length ? values.reduce((sum, v) => sum + v, 0) / values.length : 0;
}

export function spread(values: readonly number[]): { value: number; low: number; high: number } {
  if (values.length === 0) return { value: 0, low: 0, high: 0 };
  return { value: share(mean(values)), low: share(Math.min(...values)), high: share(Math.max(...values)) };
}
