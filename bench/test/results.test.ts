import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import type { LanguageResult } from '../src/experiments.ts';
import { figure, placeLabels } from '../src/figure.ts';
import { languages, references } from '../src/languages.ts';
import { resultsPage, type Results } from '../src/report.ts';
import { points, signed, signedWithRange, table } from '../src/wording.ts';

const read = (name: string): string => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const published = JSON.parse(read('results.json')) as Results;

describe('what is published', () => {
  test('belongs together: the page and the figure are made from results.json', () => {
    expect(resultsPage(published)).toBe(read('RESULTS.md'));
    expect(figure(published.languages)).toBe(read('known-share.svg'));
  });

  test('has every language, the bad ones too', () => {
    expect(published.languages.map(({ tag }) => tag)).toEqual(languages.map(({ tag }) => tag));
    expect(published.references.map(({ tag }) => tag)).toEqual(references.map(({ tag }) => tag));
  });

  test('our checker and real Hunspell never disagreed', () => {
    for (const { agreement } of published.languages) {
      expect(agreement.checked).toBeGreaterThan(1000);
      expect(agreement.different).toBe(0);
    }
  });

  test('stops at a sentence that is no longer true', () => {
    const changed = structuredClone(published);
    // Now an existing dictionary knows less than the grown one.
    changed.languages.find(({ audit }) => audit)!.audit!.known = 0.1;
    expect(() => resultsPage(changed)).toThrow(/no longer true/);
  });
});

describe('the figure', () => {
  test('names every language once, and no name lies on another', () => {
    const svg = figure(published.languages);
    for (const { name } of languages) expect(svg.split(`>${name}</text>`)).toHaveLength(2);
    const ends = Array.from({ length: 12 }, (_, i) => ({ name: `Language ${i}`, x: 400 + (i % 3) * 20, y: 300 + i }));
    const boxes = placeLabels(ends);
    for (const [i, a] of boxes.entries()) {
      for (const b of boxes.slice(i + 1)) {
        const sideBySide = Math.abs(a.labelX - b.labelX) > 70;
        expect(sideBySide || Math.abs(a.labelY - b.labelY) >= 14, `${a.name} and ${b.name}`).toBe(true);
      }
    }
  });

  test('puts points where the numbers are', () => {
    const at = (words: number, value: number) => ({ words, automatic: { value, low: value, high: value }, everything: { value, low: value, high: value } });
    const svg = figure([{ name: 'X', amounts: [at(1000, 0), at(300_000, 1)] } as LanguageResult]);
    const [, x1, y1, x2, y2] = /class="line" d="M([\d.]+) ([\d.]+)L([\d.]+) ([\d.]+)"/.exec(svg)!.map(Number);
    const tick = (label: string): number[] => new RegExp(`<text x="([\\d.]+)" y="([\\d.]+)"[^>]*>${label}</text>`).exec(svg)!.slice(1).map(Number);
    expect([x1, x2]).toEqual([tick('1,000')[0], tick('300,000')[0]]);
    expect([y1! + 5, y2! + 5]).toEqual([tick('0')[1], tick('100')[1]]);
  });
});

test('numbers are written the same way everywhere', () => {
  expect([points(0.7634), points(1), points(null), points(-0.0123), points(-0.0001)]).toEqual(['76.3', '100.0', '–', '−1.2', '0.0']);
  expect([signed(0.0123), signed(-0.0123), signed(0.0001)]).toEqual(['+1.2', '−1.2', '0.0']);
  expect(signedWithRange({ value: 0.01, low: -0.01, high: 0.03 })).toBe('+1.0 (−1.0 to +3.0)');
  expect(table(['A', 'Number'], [['x', '1'], ['long', '1,000']])).toBe('| A    | Number |\n| ---- | -----: |\n| x    |      1 |\n| long |  1,000 |');
});
