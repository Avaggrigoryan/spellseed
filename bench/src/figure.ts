import { shuffled } from './chance.ts';
import type { LanguageResult } from './experiments.ts';
import { amount } from './wording.ts';

/**
 * The known share of unseen text by amount of text, as an SVG for light and dark pages. All lines
 * have the same colour. What tells them apart is the name at the end of each, so nothing is lost
 * for somebody who sees no colours, or on paper.
 */
export function figure(results: readonly LanguageResult[]): string {
  const lines = results.map(({ name, amounts }) => ({
    name,
    points: amounts.map(({ words, automatic }) => ({ x: across(words), y: up(automatic.value) })),
  }));
  const labels = placeLabels(lines.map(({ name, points }) => ({ name, ...points.at(-1)! })));
  const xs = (points: readonly Point[]): string => points.map(({ x, y }, i) => `${i === 0 ? 'M' : 'L'}${x} ${y}`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${WIDTH} ${HEIGHT}" width="${WIDTH}" height="${HEIGHT}" role="img" aria-labelledby="title desc">
<title id="title">Known words of 100 in unseen text, by amount of text</title>
<desc id="desc">One line for each of ${results.length} languages. All rise from left to right. The numbers are in the second table of RESULTS.md.</desc>
<style>
  svg { --paper: #ffffff; --ink: #17257a; --line: #2438c9; --rule: #d5d9ee; }
  @media (prefers-color-scheme: dark) { svg { --paper: #0d1338; --ink: #e8ebff; --line: #9fb0ff; --rule: #2c3568; } }
  text { font: 15px Andika, "Noto Sans", system-ui, sans-serif; fill: var(--ink); }
  .title { font-size: 20px; font-weight: 700; }
  .name { font-size: 14.5px; stroke: var(--paper); stroke-width: 4px; stroke-linejoin: round; paint-order: stroke; }
  .line { fill: none; stroke: var(--line); stroke-width: 2; stroke-linejoin: round; stroke-linecap: round; }
  .lead { stroke: var(--ink); stroke-width: 1; }
  .end { fill: var(--line); stroke: var(--paper); stroke-width: 2; }
  .rule { stroke: var(--rule); stroke-width: 1; }
</style>
<rect width="${WIDTH}" height="${HEIGHT}" rx="8" fill="var(--paper)"/>
<text class="title" x="24" y="38">The more text, the more words a new dictionary knows</text>
<text x="24" y="64">Known words of 100 in text it has never seen, before anybody has checked a word</text>
${[0, 20, 40, 60, 80, 100].map((share) => {
  const y = up(share / 100);
  return `<path class="rule" d="M${LEFT} ${y}H${WIDTH - 24}"/><text x="${LEFT - 10}" y="${y + 5}" text-anchor="end">${share}</text>`;
}).join('\n')}
${[1000, 3000, 10_000, 30_000, 100_000, 300_000].map((words) => `<text x="${across(words)}" y="${BOTTOM + 26}" text-anchor="middle">${amount(words)}</text>`).join('\n')}
<text x="${(LEFT + RIGHT) / 2}" y="${BOTTOM + 54}" text-anchor="middle">Words of text the dictionary was grown from (each step is about three times as much)</text>
${lines.map(({ points }) => `<path class="line" d="${xs(points)}"/>`).join('\n')}
${labels.filter(({ moved }) => moved).map(({ x, y, labelX, labelY }) => `<path class="lead" d="M${x} ${y}L${labelX - 2} ${labelY - 5}"/>`).join('\n')}
${labels.map(({ x, y }) => `<circle class="end" cx="${x}" cy="${y}" r="5"/>`).join('\n')}
${labels.map(({ name, labelX, labelY }) => `<text class="name" x="${labelX}" y="${labelY}">${name}</text>`).join('\n')}
</svg>
`;
}

const [WIDTH, HEIGHT] = [860, 720];
const [LEFT, RIGHT, TOP, BOTTOM] = [58, 744, 92, 640];

interface Point {
  x: number;
  y: number;
}

const tenth = (value: number): number => Math.round(value * 10) / 10;
/** Every step to the right is so many times as much text, not so many words more. */
const across = (words: number): number => tenth(LEFT + ((Math.log10(words) - 3) / Math.log10(300)) * (RIGHT - LEFT));
const up = (share: number): number => tenth(BOTTOM - share * (BOTTOM - TOP));

interface Label extends Point {
  name: string;
  labelX: number;
  labelY: number;
  /** Too far from the end of its line to be understood without a leader. */
  moved: boolean;
}

const LINE_HEIGHT = 17;
const LETTER_WIDTH = 8;

/** Who is placed first gets the best place, so many orders are tried. */
const ORDERS = 500;

/**
 * Puts each name to the right of its line's end, or as near to that as there is room: names must not
 * lie on one another or on the end of another line, and their leaders should not run through names.
 */
export function placeLabels(ends: readonly (Point & { name: string })[]): Label[] {
  const fromAbove = [...ends].sort((a, b) => a.y - b.y);
  let best: Label[] = [];
  let least = Infinity;
  for (let order = 0; order < ORDERS; order++) {
    const placed = placeInOrder(order === 0 ? fromAbove : shuffled(fromAbove, order));
    const trouble = troubleWith(placed);
    if (trouble < least) [best, least] = [placed, trouble];
  }
  return best;
}

function placeInOrder(ends: readonly (Point & { name: string })[]): Label[] {
  const placed: Label[] = [];
  const isFree = (name: string, labelX: number, labelY: number, own: Point): boolean => {
    const width = name.length * LETTER_WIDTH;
    if (labelX + width > WIDTH - 4) return false;
    const apart = placed.every((other) =>
      Math.abs(other.labelY - labelY) >= LINE_HEIGHT || labelX > other.labelX + other.name.length * LETTER_WIDTH + 6 || other.labelX > labelX + width + 6);
    return apart && ends.every((end) => (end.x === own.x && end.y === own.y)
      || end.x < labelX - 8 || end.x > labelX + width + 8 || end.y < labelY - LINE_HEIGHT || end.y > labelY + 9);
  };
  const shifts = [0, ...Array.from({ length: 40 }, (_, i) => [-3 * (i + 1), 3 * (i + 1)]).flat()];
  for (const end of ends) {
    const shift = shifts.find((dy) => isFree(end.name, end.x + (Math.abs(dy) > 6 ? 22 : 11), end.y + 5 + dy, end)) ?? 0;
    const moved = Math.abs(shift) > 6;
    placed.push({ ...end, labelX: tenth(end.x + (moved ? 22 : 11)), labelY: tenth(end.y + 5 + shift), moved });
  }
  return placed;
}

/** How far the names are from their lines. A leader that runs through another name is worse than any distance. */
function troubleWith(labels: readonly Label[]): number {
  return labels.reduce((sum, label) => {
    const far = label.labelY - label.y - 5;
    const crossed = label.moved ? labels.filter((other) => other !== label && [0.25, 0.5, 0.75, 1].some((part) => {
      const [x, y] = [label.x + part * (label.labelX - label.x), label.y + part * (label.labelY - 5 - label.y)];
      return x > other.labelX - 2 && x < other.labelX + other.name.length * LETTER_WIDTH && y > other.labelY - 13 && y < other.labelY + 4;
    })).length : 0;
    return sum + far ** 2 + crossed * 10_000;
  }, 0);
}
