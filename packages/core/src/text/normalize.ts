import type { CleanSettings, LanguageSettings } from '../types.ts';
import { lowerCase } from '../util.ts';
import {
  EDGE, IGNORED, INNER, INVISIBLE, JOINER, LETTER, MARK, ZERO_WIDTH_SPACE, characterTable, type CharacterTable,
} from './characters.ts';
import { isWrittenWithoutSpaces } from './language.ts';
import { LONGEST_WORD, previousCharacter, scanWords, wordEnd } from './scan.ts';
import { wordCleaner } from './words.ts';

export interface RawText {
  /** The source's id, needed to find its lines in `CleanSettings.excludedLines`. */
  id: string;
  text: string;
}

/** The key of one line in `CleanSettings.excludedLines`. Lines are counted from 1. */
export function lineKey(sourceId: string, lineNumber: number): string {
  return `${sourceId}:${lineNumber}`;
}

/** Composed characters and plain `\n` line ends. Line numbers everywhere refer to this form. */
export function composeText(raw: string): string {
  return raw.replace(/\r\n?|[\v\f\u0085\u2028\u2029]/g, '\n').normalize('NFC');
}

/**
 * Empties the lines the user left out. This comes before everything else that touches lines, so the
 * numbers stay right whatever other cleaning is switched on later.
 */
export function withoutExcludedLines(texts: readonly RawText[], excludedLines: readonly string[]): string[] {
  const excluded = new Map<string, Set<number>>();
  for (const key of excludedLines) {
    const colon = key.lastIndexOf(':');
    const id = key.slice(0, colon);
    if (!excluded.has(id)) excluded.set(id, new Set());
    excluded.get(id)!.add(Number(key.slice(colon + 1)));
  }
  return texts.map(({ id, text }) => {
    const numbers = excluded.get(id);
    if (numbers === undefined) return text;
    return text
      .split('\n')
      .map((line, index) => (numbers.has(index + 1) ? '' : line))
      .join('\n');
  });
}

function withoutInvisible(text: string, keepZeroWidthSpace: boolean): string {
  // A soft hyphen at the end of a line says outright that the word goes on below.
  const joined = text.replace(/\u00ad[ \t]*\n[ \t]*(\S+)[ \t]*/g, '$1\n');
  const visible = joined.replace(keepZeroWidthSpace ? INVISIBLE_ONLY : INVISIBLE_OR_SPACE, '');
  // One of them may have kept a letter and its accent apart.
  return visible === text ? text : visible.normalize('NFC');
}
const INVISIBLE_ONLY = new RegExp(`[${INVISIBLE}]`, 'g');
const INVISIBLE_OR_SPACE = new RegExp(`[${INVISIBLE}${ZERO_WIDTH_SPACE}]`, 'g');

/** Replacements come from project files too, so a set that would fill the memory has to be refused. */
const LARGEST_GROWTH = 4;
const SMALL_TEXT = 1_000_000;

function replaceAll(text: string, from: string, to: string, limit: number): string {
  // "n → ng" must leave an existing "ng" alone, or cleaning twice would give "ngg".
  const untouched = to.includes(from) ? to : null;
  const parts = (untouched === null ? [text] : text.split(untouched)).map((part) => part.split(from));
  const places = parts.reduce((sum, pieces) => sum + pieces.length - 1, 0);
  if (places === 0) return text;
  if (text.length + places * (to.length - from.length) > limit) {
    throw new Error(`Replacing "${from.slice(0, 40)}" makes the text many times longer. Remove this replacement.`);
  }
  return parts.map((pieces) => pieces.join(to)).join(untouched ?? '');
}

function applyReplacements(text: string, replacements: CleanSettings['replacements']): string {
  const limit = LARGEST_GROWTH * text.length + SMALL_TEXT;
  let result = text;
  for (const replacement of replacements) {
    const from = composeText(replacement.from);
    const to = composeText(replacement.to);
    if (from !== '' && from !== to) result = replaceAll(result, from, to, limit);
  }
  return result === text ? text : result.normalize('NFC');
}

/** Typed hyphens, the "¬" that scanning software writes, and the Armenian and Canadian Aboriginal ones. */
const HYPHEN_AT_LINE_END = /[-‐¬֊᐀][ \t]*\n[ \t]*(?=\p{L})/gu;

/** The first letter of the run of word characters that ends at `index`. */
function wordStart(text: string, table: CharacterTable, index: number): number {
  let start = index;
  while (start > 0 && index - start < LONGEST_WORD) {
    const at = previousCharacter(text, start);
    const kind = table.at(text, at);
    const isInside = kind === LETTER || kind === MARK || kind === IGNORED || kind === JOINER || kind === INNER || kind === EDGE;
    if (!isInside) break;
    start = at;
  }
  while (start < index && table.at(text, start) !== LETTER) start++;
  return start;
}

/**
 * Puts a word together again that was split by a hyphen at the end of a line, but only if the whole
 * word occurs elsewhere: a hyphen there can also be a real one, or the start of a list. The rest of
 * the word moves up, so the number of lines stays the same.
 */
function rejoinSplitWords(texts: string[], language: LanguageSettings): string[] {
  if (!texts.some((text) => text.search(HYPHEN_AT_LINE_END) >= 0)) return texts;
  const table = characterTable(language);
  const cleanWord = wordCleaner(language, false);
  const keyOf = (surface: string) => lowerCase(cleanWord(surface), language.casing);

  const surfaces = new Set<string>();
  for (const text of texts) scanWords(text, table, (start, end) => surfaces.add(text.slice(start, end)));
  const known = new Set<string>();
  for (const surface of surfaces) known.add(keyOf(surface));

  return texts.map((text) => {
    let out = '';
    let copied = 0;
    for (const match of text.matchAll(HYPHEN_AT_LINE_END)) {
      const hyphen = match.index;
      if (hyphen < copied) continue;
      const below = hyphen + match[0].length;
      const first = text.slice(Math.max(copied, wordStart(text, table, hyphen)), hyphen);
      const second = text.slice(below, wordEnd(text, table, below, text.length));
      if (first === '') continue;
      const glue = known.has(keyOf(first + second)) ? '' : known.has(keyOf(`${first}-${second}`)) ? '-' : null;
      if (glue === null) continue;
      // Punctuation right after the word goes up with it.
      let end = below + second.length;
      while (end < text.length && !/\s/.test(text[end]!)) end++;
      out += text.slice(copied, hyphen) + glue + text.slice(below, end) + '\n';
      copied = end;
      while (text[copied] === ' ' || text[copied] === '\t') copied++;
    }
    return copied === 0 ? text : out + text.slice(copied);
  });
}

/** Lines that differ only in numbers and spacing, like page headers, count as the same line. */
function lineIdentity(line: string): string {
  return line.replace(/\p{Nd}+/gu, ' ').replace(/\s+/g, ' ').trim();
}

export interface RepeatedLine {
  /** Index of the text. */
  text: number;
  /** Counted from 1. */
  line: number;
}

const REPEATED = 3;
const WORDS_IN_LINE = 3;

/** Every copy but the first of lines with at least 3 words that occur 3 or more times in all texts together. */
export function repeatedLines(texts: readonly string[], language: LanguageSettings): RepeatedLine[] {
  const counts = new Map<string, number>();
  const identities = texts.map((text) =>
    text.split('\n').map((line) => {
      const identity = lineIdentity(line);
      if (identity.includes(' ')) counts.set(identity, (counts.get(identity) ?? 0) + 1);
      return identity;
    }),
  );

  const table = characterTable(language);
  const repeated = new Set<string>();
  for (const [identity, count] of counts) {
    if (count < REPEATED) continue;
    let words = 0;
    scanWords(identity, table, () => words++);
    if (words >= WORDS_IN_LINE) repeated.add(identity);
  }

  const seen = new Set<string>();
  const copies: RepeatedLine[] = [];
  identities.forEach((lines, text) =>
    lines.forEach((identity, index) => {
      if (!repeated.has(identity)) return;
      if (seen.has(identity)) copies.push({ text, line: index + 1 });
      seen.add(identity);
    }),
  );
  return copies;
}

function withoutRepeatedLines(texts: string[], language: LanguageSettings): string[] {
  const drop = new Map<number, Set<number>>();
  for (const { text, line } of repeatedLines(texts, language)) {
    if (!drop.has(text)) drop.set(text, new Set());
    drop.get(text)!.add(line);
  }
  return texts.map((text, index) => {
    const lines = drop.get(index);
    if (lines === undefined) return text;
    return text
      .split('\n')
      .map((line, at) => (lines.has(at + 1) ? '' : line))
      .join('\n');
  });
}

/**
 * Cleans all texts of a project together, because repeated lines and split words can only be judged
 * by looking at everything. No step changes the number of lines, except a replacement with a line
 * break in it.
 */
export function normalizeTexts(texts: readonly RawText[], language: LanguageSettings, clean: CleanSettings): string[] {
  const composed = texts.map(({ id, text }) => ({ id, text: composeText(text) }));
  const keepZeroWidthSpace = isWrittenWithoutSpaces(language.tag);
  const visible = withoutExcludedLines(composed, clean.excludedLines).map((text) =>
    applyReplacements(withoutInvisible(text, keepZeroWidthSpace), clean.replacements),
  );
  const whole = rejoinSplitWords(visible, language);
  return clean.dedupeLines ? withoutRepeatedLines(whole, language) : whole;
}

/**
 * Cleans one text as if it were the whole project. `sourceId` is needed only for `excludedLines`.
 * Cleaning a cleaned text changes nothing, unless one replacement produces what an earlier one
 * looks for.
 */
export function normalizeText(raw: string, language: LanguageSettings, clean: CleanSettings, sourceId = ''): string {
  return normalizeTexts([{ id: sourceId, text: raw }], language, clean)[0]!;
}
