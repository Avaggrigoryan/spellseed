import { decodeText } from './encoding.ts';
import { ImportError, LIMITS } from './errors.ts';
import { checkSize, cleanTitle, splitFileName, type ImportOptions, type ImportResult } from './file.ts';

export interface ListedWord {
  word: string;
  /** Only when the list gives one. */
  count?: number;
}

export interface WordListResult extends Omit<ImportResult, 'text'> {
  /** In the order of the file, each word once. */
  words: ListedWord[];
  /** How many lines held no single word. */
  skipped: number;
}

/** Up to 15 digits, which a number holds exactly. */
const COUNT = /^\d{1,15}$/;
const INVISIBLE = /[\u00ad\u200b\u2060\ufeff]/g;

/** "word", "word<tab>12", "word,12", "word;12", or "  12 word" as `uniq -c` writes it. */
function readLine(line: string): ListedWord | null {
  const cells = line.split('\t').map((cell) => cell.trim());
  if (cells.length > 1) {
    const [word, count] = cells as [string, string];
    return COUNT.test(count) ? { word, count: Number(count) } : { word };
  }
  const text = cells[0]!;
  const after = /^([^,;]+)[,;]\s*(\d{1,15})$/.exec(text);
  if (after !== null) return { word: after[1]!.trim(), count: Number(after[2]) };
  const before = /^(\d{1,15})\s+(\S+)$/.exec(text);
  if (before !== null) return { word: before[2]!, count: Number(before[1]) };
  return text === '' ? null : { word: text };
}

/** Whether the second cell of a line is a number; undefined when there is no second cell. */
function countCell(line = ''): boolean | undefined {
  const cell = line.split('\t', 2)[1]?.trim();
  return cell === undefined ? undefined : COUNT.test(cell);
}

/** A line of a Hunspell .dic: "word/FLAGS po:noun". A slash that belongs to the word is written "\/". */
function readDicLine(line: string): ListedWord | null {
  if (line.startsWith('#') || line.startsWith('\t')) return null;
  const entry = line.replace(/\t.*$/, '').replace(/\s[a-z]{2}:\S.*$/, '');
  const word = (/^(?:\\\/|[^/])*/.exec(entry)?.[0] ?? '').replaceAll('\\/', '/').trim();
  return word === '' ? null : { word };
}

/**
 * Reads a list of words: one per line, with or without a count, or the .dic half of a Hunspell
 * dictionary. Lines that hold no single word are passed over and counted in a warning.
 */
export function importWordList(name: string, bytes: Uint8Array, options: ImportOptions = {}): WordListResult {
  checkSize(bytes);
  const { base, extension } = splitFileName(name);
  const decoded = decodeText(bytes, { encoding: options.encoding });
  const title = cleanTitle(base);
  if (Array.isArray(decoded)) {
    return { title, words: [], skipped: 0, encoding: '', warnings: [], needsEncoding: true, previews: decoded };
  }

  const warnings = [...decoded.warnings];
  const lines = decoded.text.replace(/^\ufeff/, '').split(/\r\n?|\n/);
  // Every .dic starts with the number of its entries; no other list starts with a bare number.
  const isDic = extension === 'dic' || /^\d+\s*$/.test(lines[0]!);
  if (isDic && /^\s*\d+\s*$/.test(lines[0]!)) lines.shift();
  // "word<tab>count" above "water<tab>12" is a heading.
  if (!isDic && countCell(lines[0]) === false && countCell(lines[1]) === true) lines.shift();

  const words = new Map<string, ListedWord>();
  let skipped = 0;
  let flags = false;
  for (const line of lines) {
    const entry = isDic ? readDicLine(line) : readLine(line);
    if (entry === null) continue;
    if (isDic && !flags && /[^\\]\/[^/\s]/.test(line)) flags = true;
    const word = entry.word.normalize('NFC').replace(INVISIBLE, '');
    if (/\s/.test(word) || !/\p{L}/u.test(word)) {
      skipped++;
      continue;
    }
    const known = words.get(word);
    if (known === undefined) {
      if (words.size >= LIMITS.words) throw new ImportError('too-large', 'This list has more than 5 million words. Split it into smaller files.');
      words.set(word, entry.count === undefined ? { word } : { word, count: entry.count });
    } else if (entry.count !== undefined) {
      known.count = (known.count ?? 0) + entry.count;
    }
  }

  if (flags) warnings.push('Only the words themselves were read. The endings this dictionary knows are kept in its .aff file.');
  if (skipped > 0) {
    warnings.push(`${skipped} ${skipped === 1 ? 'line was' : 'lines were'} left out: no letters, or more than one word.`);
  }
  if (words.size === 0) warnings.push('There are no words in this file.');
  return { title, words: [...words.values()], skipped, encoding: decoded.encoding, warnings, needsEncoding: false, previews: [] };
}
