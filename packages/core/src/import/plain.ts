/** Formats that are text already, but with things in between that are not words. */
import { htmlToText } from './html.ts';

/** [text](address "title") or [text][name], with or without "!". No "[" inside, so odd files stay fast. */
const LINK = /!?\[([^[\]]{0,500})\](?:\([^)\s[]{0,2000}(?:\s[^)[]{0,500})?\)|\[[^[\]]{0,200}\])/g;

/** Markdown without its markup. */
export function markdownToText(source: string): string {
  const lines: string[] = [];
  let fence = '';
  const all = source.split('\n');
  let start = 0;
  if (all[0]?.trimEnd() === '---') {
    const end = all.findIndex((line, index) => index > 0 && /^(?:---|\.\.\.)\s*$/.test(line));
    if (end > 0) start = end + 1;
  }
  for (const line of all.slice(start)) {
    const mark = /^\s{0,3}(`{3,}|~{3,})/.exec(line)?.[1];
    if (fence !== '') {
      if (mark !== undefined && mark.startsWith(fence)) fence = '';
      continue;
    }
    if (mark !== undefined) {
      fence = mark;
      continue;
    }
    // Link targets, table rulers and lines under headings.
    if (/^\s{0,3}\[[^\]]{1,200}\]:\s/.test(line) || /^[\s|:=*_-]*$/.test(line)) lines.push('');
    // One line per table cell, as in the other formats.
    else if (/^\s*\|/.test(line)) lines.push(...line.split(/(?<!\\)\|/).map(inlineMarkdown).filter((cell) => cell !== ''));
    else lines.push(inlineMarkdown(line));
  }
  const text = lines.join('\n');
  return /<[a-z!/]/i.test(text) ? htmlToText(`<pre>${text}</pre>`).text : text.trim();
}

/** What a backslash stands before is no markup; the backslashes themselves go last. */
function inlineMarkdown(line: string): string {
  return line
    .replace(/^\s{0,3}(?:>\s?)+/, '')
    .replace(/^\s{0,3}#{1,6}\s+/, '')
    .replace(/^\s*(?:[-*+]|\d{1,9}[.)])\s+(?:\[[ xX]\]\s+)?/, '')
    // Twice, because a picture can be the text of a link.
    .replace(LINK, '$1')
    .replace(LINK, '$1')
    // A backtick after a letter is an apostrophe to many people: go`zal.
    .replace(/(?<![\p{L}\p{M}`\\])(`{1,2})([^`]{1,500})\1(?!`)/gu, ' ')
    .replace(/(?<!\\)\*{1,3}|~~/g, '')
    .replace(/(?<![\p{L}\p{M}\p{N}\\])_{1,3}|(?<!\\)_{1,3}(?![\p{L}\p{M}\p{N}])/gu, '')
    .replace(/\\([\\`*_{}[\]()#+.!|<>~-])/g, '$1')
    .trim();
}

/** SubRip and WebVTT: what is said, without numbers, times and formatting. */
export function subtitlesToText(source: string): string {
  const TIMING = /^\s*(?:\d+:)?\d{1,2}:\d{2}[.,]\d{1,3}\s*-->/;
  const out: string[] = [];
  // Blocks are separated by empty lines; what stands above the time line is a number or a name.
  for (const block of source.split(/\n[ \t]*\n/)) {
    const lines = block.split('\n');
    const timing = lines.findIndex((line) => TIMING.test(line));
    if (timing < 0) {
      if (/^\s*(?:WEBVTT|NOTE|STYLE|REGION)\b/.test(block)) continue;
      out.push(...lines.map(plainCue));
    } else {
      out.push(...lines.slice(timing + 1).filter((line) => !TIMING.test(line)).map(plainCue));
    }
  }
  // Rolling captions show each line again under the next one.
  return out.filter((line, index) => line !== '' && line !== out[index - 1]).join('\n');
}

function plainCue(line: string): string {
  const withoutTags = line.replace(/\{\\[^}]{0,200}\}/g, '');
  return (/[<&]/.test(withoutTags) ? htmlToText(withoutTags).text : withoutTags).trim();
}

/** The cells of a table that hold any letters, one per line. */
export function tableToText(source: string, separator?: string): string {
  const delimiter = separator ?? likelyDelimiter(source);
  // A stray quote would swallow the rest of the file, so then quotes are read as plain characters.
  const cells = readCells(source, delimiter, true) ?? readCells(source, delimiter, false)!;
  return cells
    .map((cell) => cell.trim())
    .filter((cell) => /\p{L}/u.test(cell))
    .join('\n');
}

function likelyDelimiter(source: string): string {
  const start = source.slice(0, 10_000).replace(/"[^"]{0,1000}"/g, '');
  const count = (char: string) => start.split(char).length;
  return [';', '\t'].reduce((best, char) => (count(char) > count(best) ? char : best), ',');
}

/** Null when a quoted cell is never closed. */
function readCells(source: string, delimiter: string, quotes: boolean): string[] | null {
  const cells: string[] = [];
  let i = 0;
  while (i <= source.length) {
    let cell = '';
    if (quotes && source[i] === '"') {
      i++;
      for (;;) {
        const close = source.indexOf('"', i);
        if (close < 0) return null;
        cell += source.slice(i, close);
        i = close + 1;
        if (source[i] !== '"') break;
        cell += '"';
        i++;
      }
    }
    let end = i;
    while (end < source.length && source[end] !== delimiter && source[end] !== '\n') end++;
    cells.push(cell + source.slice(i, end));
    i = end + 1;
  }
  return cells;
}
