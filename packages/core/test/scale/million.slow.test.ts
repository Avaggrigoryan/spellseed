import { describe, expect, test } from 'vitest';
import { createEngine } from '@spellseed/engine';
import { defaultLanguage, packProject, unpackProject } from '../../src/index.ts';
import { millionWords, wayToDictionary } from './way.ts';

// The limits are about eight times what an ordinary computer needs, and more for the short steps. They
// fail when a step has begun to take time that grows with the square of the text, not when the machine
// is slow or busy.
describe('a million words, from files to a finished dictionary', () => {
  const files = millionWords();
  const { steps, project, lexicon, compiled, check, report } = wayToDictionary(files, defaultLanguage('qaa'));
  const took = (name: string): number => steps.find((step) => step.name === name)!.ms;

  test('is that large', () => {
    expect(lexicon.totalTokens).toBeGreaterThan(1_000_000);
    expect(lexicon.entries.length).toBeGreaterThan(100_000);
  });

  test('no step takes unreasonably long', () => {
    console.log(steps.map(({ name, ms }) => `${name} ${ms.toFixed(0)} ms`).join(', '));
    expect(took('read the files')).toBeLessThan(6000);
    expect(took('split them into words and count')).toBeLessThan(16_000);
    expect(took('look for odd words')).toBeLessThan(6000);
    expect(took('apply the automatic rule')).toBeLessThan(500);
    expect(took('write the dictionary')).toBeLessThan(3000);
    expect(took('open it in the checker')).toBeLessThan(1000);
    expect(took('make the report card')).toBeLessThan(5000);
  });

  test('gives a dictionary that works in our checker and in Hunspell', async () => {
    expect(compiled.stats.accepts).toBeGreaterThan(30_000);
    expect(report.textWords).toBe(lexicon.totalTokens);
    const hunspell = await createEngine(compiled.aff, compiled.dic);
    const sample = lexicon.entries.filter(({ id }) => id % 97 === 0).map(({ word }) => word);
    expect(sample.length).toBeGreaterThan(1000);
    expect(sample.filter((word) => check(word) !== hunspell.check(word))).toEqual([]);
    expect(sample.some(check)).toBe(true);
    expect(sample.every(check)).toBe(false);
    hunspell.dispose();
  });

  test('can be saved and opened again', () => {
    const start = performance.now();
    const packed = packProject(project);
    const opened = unpackProject(packed);
    const ms = performance.now() - start;
    console.log(`saved and opened in ${ms.toFixed(0)} ms, ${(packed.length / 1e6).toFixed(1)} MB`);
    expect(opened.sources.map(({ text }) => text)).toEqual(project.sources.map(({ text }) => text));
    expect(ms).toBeLessThan(8000);
  });
});
