import { describe, expect, test } from 'vitest';
import { coverageOf, indexRecognition, measure } from '../../src/measure/index.ts';
import { reviewQueue, suspicion, wordStates } from '../../src/review/index.ts';
import type { Lexicon, Project } from '../../src/types.ts';
import { decide, lexicon, project } from '../review/helpers.ts';
import { endings } from './helpers.ts';
import { world } from './simulation.ts';

/** The quickest of three runs, because other programs on the machine only ever make a run slower. */
function quickest<T>(work: () => T): { ms: number; result: T } {
  let ms = Infinity;
  let result!: T;
  for (let i = 0; i < 3; i++) {
    const start = performance.now();
    result = work();
    ms = Math.min(ms, performance.now() - start);
  }
  return { ms, result };
}

// Limits are several times what a laptop needs, so that they fail for a wrong algorithm and not for a slow machine.
describe('a million words, more than 100,000 of them different', () => {
  const forms = ['', 'lar', 'da', 'nin', 'im', 'dan', 'larda', 'li', 'lik', 'siz'];
  const from = world({ vocabulary: 15_000, zipf: 1, endings: forms });
  const lex: Lexicon = lexicon(
    Array.from({ length: 10 }, (_, i) => {
      const words = from.write(105_000, i);
      return words.map((word, n) => (n % 200 === 0 ? `${word}-${words[n + 1]}` : word));
    }),
  );
  const frequent = [...lex.entries].sort((a, b) => b.count - a.count || a.id - b.id);
  const bases = frequent.filter((e) => lex.byKey.has(`${e.word}lar`)).slice(0, 5000).map((e) => e.word);
  const before: Project = project({
    decisions: decide('yes', ...frequent.slice(0, 5000).map((e) => e.word)),
    patterns: Array.from({ length: 20 }, (_, i) => endings(bases.filter((_word, n) => n % 20 === i), forms.slice(1))),
  });

  test('is that large', () => {
    expect(lex.tokens.length).toBeGreaterThan(1_000_000);
    expect(lex.entries.length).toBeGreaterThan(100_000);
    expect(lex.entries.length).toBeLessThan(150_000);
  });

  test('suspicion, states, queue and report', () => {
    const found = quickest(() => suspicion(lex, before.language));
    const states = quickest(() => wordStates(before, lex, found.result));
    const queue = quickest(() => reviewQueue(lex, found.result, states.result));
    const report = quickest(() => measure(before, lex, states.result));
    console.log(`suspicion ${found.ms.toFixed(0)} ms, states ${states.ms.toFixed(0)}, queue ${queue.ms.toFixed(0)}, report with dictionary ${report.ms.toFixed(0)}`);
    expect(found.ms).toBeLessThan(5000);
    expect(states.ms).toBeLessThan(500);
    expect(queue.ms).toBeLessThan(1000);
    expect(report.ms).toBeLessThan(20_000);
  });

  test('coverage after one more decision', () => {
    const suspicions = suspicion(lex, before.language);
    const recognition = indexRecognition(before, lex);
    const statesBefore = wordStates(before, lex, suspicions);
    const first = coverageOf(recognition, statesBefore);
    const open = frequent.find((e) => !first.known[e.id])!;
    const after: Project = { ...before, decisions: new Map(before.decisions).set(open.word, { word: open.word, verdict: 'yes' }) };
    const states = wordStates(after, lex, suspicions);
    // Hyphenated words are looked up again every time, so there should be some.
    expect(recognition.parts.size).toBeGreaterThan(1000);
    const again = quickest(() => coverageOf(indexRecognition(after, lex, recognition), states));
    console.log(`coverage after a decision ${again.ms.toFixed(1)} ms`);
    expect(again.result.running).toBeGreaterThan(first.running);
    expect(again.ms).toBeLessThan(50);
  });
});
