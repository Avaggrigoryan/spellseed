import { inHundred } from '@spellseed/core';

/** What can be written to: process.stdout, process.stderr, or a list of pieces in tests. */
export interface Stream {
  write(text: string): unknown;
  isTTY?: boolean;
  columns?: number;
}

const NUMBERS = new Intl.NumberFormat('en');
const WIDEST = 100;
const USUAL = 80;

/** Whole numbers the way English writes them: 12,345. */
export const number = (value: number): string => NUMBERS.format(value);

/** "1 word", "2 words" */
export function count(value: number, one: string, many = `${one}s`): string {
  return `${number(value)} ${value === 1 ? one : many}`;
}

/** "94 of 100", and never "100 of 100" when something was missed or "0 of 100" when something was not. */
export function ofHundred(share: number): string {
  const rounded = inHundred(share);
  if (rounded === 100 && share < 1) return '99 of 100';
  return rounded === 0 && share > 0 ? 'fewer than 1 of 100' : `${rounded} of 100`;
}

/** Marks that sit on another letter, and characters that show nothing. */
const NO_WIDTH = /[\p{M}\p{Cf}]/u;
/** Drawn two columns wide by terminals. */
const DOUBLE_WIDTH = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Emoji_Presentation}\uff01-\uff60]/u;

/** How many columns a text takes up. */
export function widthOf(text: string): number {
  let width = 0;
  for (const char of text.replace(/\u001b\[[0-9;]*m/g, '')) {
    if (char >= ' ' && char <= '~') width++;
    else if (!NO_WIDTH.test(char)) width += DOUBLE_WIDTH.test(char) ? 2 : 1;
  }
  return width;
}

/**
 * Control characters can make the terminal do things, such as erase lines or change the title of its window. The others
 * turn the direction of writing around, so that a file name looks like another one.
 */
const HARMFUL = '[\\p{Cc}\\u2028-\\u202e\\u2066-\\u2069]';
const HARMFUL_RUN = new RegExp(`${HARMFUL}+`, 'gu');
/** The same, but for line ends and for the styles that are used below. */
const HARMFUL_OR_STYLE = new RegExp(`\\u001b\\[(?:1|2|22|4;31|24;39)m|(?!\\n)${HARMFUL}`, 'gu');

/** For words, titles and file names. */
export function harmless(text: string): string {
  return text.replace(HARMFUL_RUN, ' ');
}

/** A path the way it has to be typed. Double quotation marks work in all shells of Linux and Windows. */
export function quoted(name: string): string {
  return /^[\p{L}\p{M}\p{N}_./\\:~-]+$/u.test(name) ? name : `"${name}"`;
}

/** Breaks a paragraph into lines between words. */
export function wrap(text: string, width: number): string[] {
  const lines: string[] = [];
  let line = '';
  let used = 0;
  for (const word of text.split(' ')) {
    const needed = widthOf(word);
    if (line !== '' && used + 1 + needed > width) {
      lines.push(line);
      line = word;
      used = needed;
    } else {
      line = line === '' ? word : `${line} ${word}`;
      used += needed + (used === 0 ? 0 : 1);
    }
  }
  return [...lines, line];
}

export interface Column {
  /** Numbers stand to the right. */
  right?: boolean;
}

/** Writes results for people. Styles are left out when nobody is looking at a terminal or NO_COLOR is set. */
export class Terminal {
  readonly width: number;
  readonly #stream: Stream;
  readonly #styled: boolean;

  constructor(stream: Stream, env: Record<string, string | undefined>) {
    this.#stream = stream;
    this.#styled = stream.isTTY === true && !env['NO_COLOR'] && env['TERM'] !== 'dumb';
    this.width = Math.max(20, Math.min(WIDEST, stream.isTTY ? (stream.columns || USUAL) : USUAL));
  }

  bold(text: string): string {
    return this.#style(text, '1', '22');
  }

  /** Less important than the text around it. */
  quiet(text: string): string {
    return this.#style(text, '2', '22');
  }

  /** A word the way a word processor shows it when it is not in the list. Red is kept for this. */
  underlined(text: string): string {
    return this.#style(text, '4;31', '24;39');
  }

  /** Everything goes through here, so nothing that a project, a text or a file name holds can reach the terminal as a command. */
  line(text = ''): void {
    const safe = text.replace(HARMFUL_OR_STYLE, (found) => (this.#styled && found.length > 1 ? found : found.length > 1 ? '' : ' '));
    this.#stream.write(`${safe}\n`);
  }

  heading(text: string): void {
    this.line(this.bold(text));
  }

  /** A paragraph, broken to fit. Further lines are indented like the first, or by `hanging`. */
  text(paragraph: string, indent = 0, hanging = indent): void {
    const lines = wrap(paragraph, this.width - Math.max(indent, hanging));
    lines.forEach((line, i) => this.line(' '.repeat(i === 0 ? indent : hanging) + line));
  }

  /** Rows with aligned columns. The last column is broken to fit when it is text. */
  table(rows: readonly (readonly string[])[], columns: readonly Column[] = [], indent = 2): void {
    const widths: number[] = [];
    for (const row of rows) row.forEach((cell, i) => (widths[i] = Math.max(widths[i] ?? 0, widthOf(cell))));
    for (const row of rows) {
      const last = row.length - 1;
      let line = ' '.repeat(indent);
      row.slice(0, last).forEach((cell, i) => {
        const gap = ' '.repeat(widths[i]! - widthOf(cell));
        line += `${columns[i]?.right ? gap + cell : cell + gap}  `;
      });
      const start = widthOf(line);
      if (columns[last]?.right) this.line(line + ' '.repeat(widths[last]! - widthOf(row[last]!)) + row[last]!);
      else {
        // Too little room left for a readable column: let the terminal break it.
        const room = this.width - start;
        const [first = '', ...rest] = room < 16 ? [row[last]!] : wrap(row[last]!, room);
        this.line((line + first).trimEnd());
        for (const more of rest) this.line(' '.repeat(start) + more);
      }
    }
  }

  #style(text: string, on: string, off: string): string {
    return this.#styled ? `\u001b[${on}m${text}\u001b[${off}m` : text;
  }
}
