export interface CurvePoint {
  words: number;
  running: number;
}

/** Three points are the least that can show whether a line fits at all. */
const POINTS = 3;

/**
 * What the last point of a learning curve would be with twice as much text.
 *
 * The share of unknown words falls roughly along a straight line when both axes are logarithmic, so
 * a line is fitted and extended. Only the last points count, because the line bends: with little text
 * hardly any word is seen often enough to be accepted. Held against twice the text in 18 languages
 * (bench/), a line through all five points was 2.7 points too low on average, through the last three 1.2.
 *
 * It may promise no more progress per doubling than the last step of the curve really brought: curves
 * also flatten, for example because nobody reviewed the rare words. It assumes that the new text is of
 * the same kind and that its words get the same attention as the words so far. Null when the curve
 * cannot tell.
 */
export function forecastDouble(curve: readonly CurvePoint[]): number | null {
  const last = curve.at(-1);
  const before = curve.at(-2);
  if (!last || !before || curve.length < POINTS) return null;
  if (last.running >= 1) return 1;
  // Nothing is known at any size: there is no progress to extend.
  if (last.running <= 0) return null;

  const recent = curve.slice(-POINTS);
  const x = recent.map((p) => Math.log(p.words));
  // A sample that happened to be covered completely still has unknown words beyond it.
  const y = recent.map((p) => Math.log(Math.max(1 - p.running, 1e-4)));
  const n = recent.length;
  const xMean = x.reduce((a, b) => a + b, 0) / n;
  const yMean = y.reduce((a, b) => a + b, 0) / n;
  const spreadX = x.reduce((sum, v) => sum + (v - xMean) ** 2, 0);
  const lastStep = x[n - 1]! - x[n - 2]!;
  if (!(spreadX > 0) || !(lastStep > 0)) return null;
  const slope = x.reduce((sum, v, i) => sum + (v - xMean) * (y[i]! - yMean), 0) / spreadX;

  const target = x[n - 1]! + Math.LN2;
  const line = yMean + slope * (target - xMean);
  const atLastRate = y[n - 1]! + ((y[n - 1]! - y[n - 2]!) / lastStep) * Math.LN2;
  // More text never makes a dictionary worse, so the present value is the floor.
  return 1 - Math.exp(Math.min(y[n - 1]!, Math.max(line, atLastRate)));
}
