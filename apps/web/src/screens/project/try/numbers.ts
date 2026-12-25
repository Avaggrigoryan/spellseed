import type { ReportCard } from '@spellseed/core';

/** "94" for "94 of 100". 100 is only ever said when it is true, as in the packages. */
export function ofHundred(share: number): number {
  return share < 1 ? Math.min(99, Math.round(share * 100)) : 100;
}

export interface CurvePoint {
  words: number;
  share: number;
  isForecast: boolean;
}

/** What was measured with growing amounts of text and, when it can be said, what twice as much might bring. */
export function curvePoints({ curve, forecastDouble }: ReportCard): CurvePoint[] {
  const points = curve.map(({ words, running }): CurvePoint => ({ words, share: running, isForecast: false }));
  const last = points.at(-1);
  if (last && forecastDouble !== null) points.push({ words: last.words * 2, share: forecastDouble, isForecast: true });
  return points;
}

export interface Scale {
  /** Shares that get a line across, the lowest at the foot of the drawing. The highest is always 1. */
  lines: number[];
  /** Place in the drawing, 0 to 100 from the start and from the top. */
  x: (words: number) => number;
  y: (share: number) => number;
}

/** Steps between the lines, in hundredths. The first that needs no more than five of them. */
const STEPS = [2, 5, 10, 20, 25];

/** Fits the drawing to the points: the lowest line is below the lowest point, the top is "knows everything". */
export function scaleFor(points: readonly CurvePoint[]): Scale {
  const lowest = Math.min(...points.map(({ share }) => share)) * 100;
  const widest = Math.max(1, ...points.map(({ words }) => words));
  const step = STEPS.find((size) => (100 - lowest) / size <= 5) ?? 25;
  const foot = Math.floor(lowest / step) * step;
  const lines = Array.from({ length: (100 - foot) / step + 1 }, (_, index) => (foot + index * step) / 100);
  // Everything can be known from the first word on; the drawing still needs some height.
  if (lines.length === 1) lines.unshift((100 - step) / 100);
  const [low] = lines as [number];
  return { lines, x: (words) => (words / widest) * 100, y: (share) => ((1 - share) / (1 - low)) * 100 };
}
