/** How numbers and tables are written, everywhere in the results. */
import type { Range } from './chance.ts';

const DASH = '–';

/** A share as "of 100", with one digit after the point. A dash when it was not measured. */
export const points = (share: number | null | undefined): string => (share == null ? DASH : tenth(share * 100));

/** Never "-0.0". */
const tenth = (value: number): string => (Math.abs(value) < 0.05 ? '0.0' : value.toFixed(1).replace('-', '−'));

/** A difference between two shares, with its sign. */
export const signed = (difference: number): string => (difference * 100 >= 0.05 ? `+${points(difference)}` : points(difference));

export const withRange = (value: number, { low, high }: Range): string => `${points(value)} (${points(low)} to ${points(high)})`;

export const signedWithRange = ({ value, low, high }: Range & { value: number }): string => `${signed(value)} (${signed(low)} to ${signed(high)})`;

export const amount = (count: number): string => count.toLocaleString('en');

/** "Tamil, Turkish and Welsh" */
export const listOf = (names: readonly string[]): string =>
  names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;

/** A table in Markdown. The first column is text; the others are numbers and stand to the right. */
export function table(head: readonly string[], rows: readonly (readonly string[])[], textColumns = 1): string {
  const widths = head.map((title, i) => Math.max(3, title.length, ...rows.map((row) => row[i]!.length)));
  const line = (cells: readonly string[]): string =>
    `| ${cells.map((cell, i) => (i < textColumns ? cell.padEnd(widths[i]!) : cell.padStart(widths[i]!))).join(' | ')} |`;
  const rule = `| ${widths.map((width, i) => (i < textColumns ? '-'.repeat(width) : `${'-'.repeat(width - 1)}:`)).join(' | ')} |`;
  return [line(head), rule, ...rows.map(line)].join('\n');
}
