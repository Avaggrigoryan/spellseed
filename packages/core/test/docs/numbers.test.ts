import { describe, expect, it } from 'vitest';
import { anchorsOf, read, withoutCode } from './helpers.ts';

const readme = read('README.md');
const results = read('bench/RESULTS.md');
const [before = '', part = '', after = ''] = readme.split(/<!-- \/?benchmark -->/);

/** "2,000" and "92.0", but not the digits of a link. A minus sign counts. */
const numbersIn = (text: string) => text.replace(/\]\([^)]*\)/g, ']').match(/[+−]?\d+(?:,\d{3})*(?:\.\d+)?/g) ?? [];
const bare = (number: string) => number.replace(/^\+/, '');
const missing = (text: string, source: string) => {
  const known = new Set(numbersIn(source).map(bare));
  return numbersIn(text).filter((number) => !known.has(bare(number)));
};

/** The text of the results below one heading. */
function resultsUnder(anchor: string): string {
  const sections = results.split(/^(?=## )/m);
  const found = sections.find((section) => anchorsOf(section)[0] === anchor);
  if (!found) throw new Error(`bench/RESULTS.md has no part "${anchor}"`);
  return found;
}

/** Only its sentences and sums: among the hundreds of numbers in the tables, a wrong one would find its match by chance. */
const summary = (text: string) => text.split('\n').filter((line) => !line.startsWith('|') || line.includes('**All**')).join('\n');

describe('numbers of the benchmark in README.md', () => {
  const blocks = part.split(/\n\s*\n|\n(?=- )/).filter((block) => block.trim() !== '');
  const rows = part.split('\n').filter((line) => line.startsWith('|')).slice(2);
  const prose = blocks.filter((block) => !block.trimStart().startsWith('|'));

  it('has them all between the two marks', () => {
    expect(after).not.toBe('');
    expect(rows.length).toBeGreaterThan(5);
    expect(prose.length).toBeGreaterThan(5);
    expect(`${before}${after}`).not.toMatch(/\d of 100/);
  });

  it.each(prose.map((block) => [block.trim().slice(0, 60).replace(/\s+/g, ' '), block]))('%s', (_, block) => {
    const anchors = [...block.matchAll(/bench\/RESULTS\.md#([\w-]+)/g)].map((match) => match[1]!);
    // Where a sentence names its part of the results, the number has to be in that part.
    const source = anchors.length > 0 ? anchors.map(resultsUnder).join('\n') : results;
    expect(missing(block, summary(source))).toEqual([]);
  });

  it.each(rows)('%s', (row) => {
    const language = /^\| (\p{L}+)/u.exec(row)![1]!;
    const lines = results.split('\n').filter((line) => line.startsWith('|') && line.includes(language) || line.includes(`${language} after`));
    const [, , words, grown, reviewed, existing] = row.split('|').map((cell) => cell.trim());
    const first = lines.find((line) => line.split('|').length === 7 && line.includes(words!))!;
    expect(first.split('|').map((cell) => cell.trim().split(' ')[0])[4]).toBe(grown);
    const answered = resultsUnder('3-what-does-checking-words-add').split('\n').find((line) => line.startsWith(`| ${language} `));
    if (answered === undefined) {
      expect([reviewed, existing]).toEqual(['–', 'none']);
    } else {
      const cells = answered.split('|').map((cell) => cell.trim());
      expect(reviewed!.split(' ')[0]).toBe(cells[5]!.split(' ')[0]);
      expect(existing).toBe(cells[7]);
    }
    expect(missing(row, lines.join('\n'))).toEqual([]);
  });

  it('names the best, the middle and the worst language rightly', () => {
    const { languages } = JSON.parse(read('bench/results.json')) as { languages: { name: string; automatic: { known: number } }[] };
    const byKnown = [...languages].sort((a, b) => b.automatic.known - a.automatic.known).map(({ name }) => name);
    const named = (which: string) => rows.find((row) => row.includes(`(the ${which}`))!.split(' ')[1];
    expect([named('best'), named('middle'), named('worst')]).toEqual([byKnown[0], byKnown[(byKnown.length - 1) / 2], byKnown.at(-1)]);
  });

  it('would notice', () => {
    expect(missing('It knew 92.1 of 100.', 'It knew 92.0 of 100.')).toEqual(['92.1']);
    expect(missing('10,297 and 9', '10,297 and 0.9')).toEqual(['9']);
  });

  it('is right in the guide, too', () => {
    const quoted = withoutCode(read('docs/GUIDE.md')).match(/\d+\.\d(?![\d.])/g)!;
    expect(quoted).toContain('85.7');
    // 24.2 is the version of LibreOffice that was tried.
    expect(quoted.filter((number) => number !== '24.2' && missing(number, results).length > 0)).toEqual([]);
  });
});
