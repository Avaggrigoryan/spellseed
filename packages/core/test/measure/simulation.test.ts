import { describe, expect, test } from 'vitest';
import type { Pattern } from '../../src/types.ts';
import { endings } from './helpers.ts';
import { experiment, world } from './simulation.ts';

const mean = (values: number[]): number => values.reduce((a, b) => a + b, 0) / values.length;
const SEEDS = [1, 2, 3];

describe('the estimate against the truth', () => {
  const plain = world({ vocabulary: 40_000, zipf: 1.05 });
  const topical = world({ vocabulary: 20_000, zipf: 1.05, topics: 0.4 });

  // Who reviewed how much is what an estimate gets wrong most easily: with a limited number of
  // answers the words seen twice are done and those seen once are not.
  test.each([
    ['only the automatic rule', plain, { words: 20_000, sources: 1, reviewed: 0 }],
    ['1,500 answers', plain, { words: 20_000, sources: 1, reviewed: 1500 }],
    ['1,500 answers and no automatic rule', plain, { words: 20_000, sources: 1, reviewed: 1500, review: { autoAccept: false } }],
    ['every word reviewed', plain, { words: 20_000, sources: 1, reviewed: Infinity }],
    ['ten sources with topics of their own', topical, { words: 40_000, sources: 10, reviewed: 2000 }],
  ])('%s: a little below, never above', (_name, from, options) => {
    const errors = SEEDS.map((seed) => {
      const { report, truth } = experiment(from, { ...options, seed });
      return report.running.value - truth;
    });
    expect(mean(errors)).toBeLessThan(0.002);
    expect(mean(errors)).toBeGreaterThan(-0.045);
    for (const error of errors) expect(error).toBeLessThan(0.01);
  });

  test('words made by a pattern', () => {
    const forms = ['', 'lar', 'da', 'nin', 'im', 'dan', 'larda', 'li'];
    const from = world({ vocabulary: 8000, zipf: 1.05, endings: forms.map((e) => (e ? `k${e}` : 'k')) });
    // Confirmed are the words that the text has both alone and with an ending.
    const pattern = (counts: Map<string, number>): Pattern =>
      endings([...counts.keys()].filter((w) => forms.some((e) => e && counts.has(w + e))), forms.slice(1));
    const errors = SEEDS.map((seed) => {
      const { report, truth } = experiment(from, { words: 20_000, sources: 1, reviewed: 0, seed, pattern });
      expect(truth).toBeGreaterThan(0.6);
      return report.running.value - truth;
    });
    expect(Math.abs(mean(errors))).toBeLessThan(0.02);
  });
});

describe('the forecast against twice as much text', () => {
  test.each([
    ['only the automatic rule', 0],
    ['every word reviewed', Infinity],
  ])('%s: improves, and is not promised more than comes true', (_name, reviewed) => {
    const from = world({ vocabulary: 100_000, zipf: 1.1 });
    const runs = SEEDS.map((seed) => {
      const now = experiment(from, { words: 20_000, sources: 1, reviewed, seed });
      const later = experiment(from, { words: 40_000, sources: 1, reviewed, seed });
      return { value: now.report.running.value, forecast: now.report.forecastDouble!, reported: later.report.running.value, truth: later.truth };
    });
    for (const { value, forecast } of runs) expect(forecast).toBeGreaterThan(value + 0.02);
    // Against the report the user will get with twice the text, and against what that dictionary can do.
    expect(Math.abs(mean(runs.map((r) => r.forecast - r.reported)))).toBeLessThan(0.02);
    expect(mean(runs.map((r) => r.forecast - r.truth))).toBeLessThan(0);
  });
});
