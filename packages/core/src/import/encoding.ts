import { ImportError } from './errors.ts';

export interface EncodingPreview {
  /** A name that can be handed back as `encoding`. */
  encoding: string;
  /** Some lines with special characters, as they would look. */
  text: string;
}

export interface DecodedText {
  text: string;
  encoding: string;
  warnings: string[];
}

/**
 * Older encodings to offer when a file is not Unicode, the most widespread first: that order decides
 * between two that fit equally well.
 */
const LEGACY = [
  'windows-1252', 'windows-1251', 'windows-1250', 'windows-1254', 'windows-1256', 'windows-1253', 'windows-1255',
  'windows-1257', 'windows-1258', 'iso-8859-2', 'iso-8859-3', 'iso-8859-4', 'iso-8859-10', 'iso-8859-14',
  'iso-8859-16', 'macintosh', 'koi8-u', 'ibm866', 'x-mac-cyrillic', 'windows-874', 'gb18030', 'big5', 'shift_jis',
  'euc-kr',
];

/** Usually this many are offered; more only when they are as plausible as the best one. */
const PREVIEWS = 5;
const MOST_PREVIEWS = 10;
const PREVIEW_LENGTH = 300;
const SAMPLE_BYTES = 4096;

function decode(bytes: Uint8Array, encoding: string, fatal: boolean): string {
  return new TextDecoder(encoding, { fatal }).decode(bytes);
}

function strictly(bytes: Uint8Array, encoding: string): string | null {
  try {
    return decode(bytes, encoding, true);
  } catch {
    // Either the bytes do not fit, or this browser does not know the encoding.
    return null;
  }
}

/**
 * UTF-16 without a byte-order mark gives itself away by zero bytes, from spaces and line ends, that
 * nearly all fall on the same side of each pair; a few letters, such as U+1E900 of Adlam, have one on
 * the other side. No other text has zero bytes.
 */
function utf16WithoutMark(bytes: Uint8Array): 'utf-16le' | 'utf-16be' | null {
  const sample = bytes.subarray(0, 65536);
  const zeros = [0, 0];
  sample.forEach((byte, index) => {
    if (byte === 0) zeros[index % 2]!++;
  });
  const [even, odd] = zeros as [number, number];
  if (Math.max(even, odd) * 50 < sample.length / 2) return null;
  if (odd > 4 * even) return 'utf-16le';
  return even > 4 * odd ? 'utf-16be' : null;
}

function looksBinary(bytes: Uint8Array): boolean {
  let control = 0;
  const sample = bytes.subarray(0, 65536);
  for (const byte of sample) {
    if (byte === 0) return true;
    if (byte < 0x20 && !(byte >= 0x09 && byte <= 0x0d)) control++;
  }
  return control * 100 > sample.length;
}

/** The first lines that have anything but plain ASCII, because only they show a difference. */
function tellingSample(bytes: Uint8Array): Uint8Array {
  const pieces: number[] = [];
  let lineStart = 0;
  let telling = false;
  for (let i = 0; i <= bytes.length && pieces.length < SAMPLE_BYTES; i++) {
    if (i < bytes.length && bytes[i] !== 0x0a) {
      if (bytes[i]! >= 0x80) telling = true;
      continue;
    }
    if (telling) pieces.push(...bytes.subarray(lineStart, Math.min(i + 1, lineStart + SAMPLE_BYTES)));
    lineStart = i + 1;
    telling = false;
  }
  return Uint8Array.from(pieces);
}

const LETTER = /\p{L}/u;

/** Average plausibility of the special characters: real words, not letters and symbols thrown together. */
export function plausibility(text: string): number {
  const chars = [...text];
  let sum = 0;
  let count = 0;
  chars.forEach((char, i) => {
    if (char < '\u0080') return;
    count++;
    const before = chars[i - 1] ?? ' ';
    const after = chars[i + 1] ?? ' ';
    const inWord = LETTER.test(before) && LETTER.test(after);
    if (/[\p{Cc}\p{Cn}\p{Co}]/u.test(char)) sum -= 20;
    else if (LETTER.test(char)) {
      sum += 1;
      if (/\p{Lu}/u.test(char) && /\p{Ll}/u.test(before)) sum -= 4;
      // Words of accented Latin letters only are Cyrillic, Greek or Hebrew seen through the wrong table.
      if (/\p{Script=Latin}/u.test(char) && isSpecialLetter(before) && isSpecialLetter(after)) sum -= 3;
      const neighbour = LETTER.test(before) ? before : LETTER.test(after) ? after : char;
      if (!sameScript(char, neighbour)) sum -= 4;
    } else if (/\p{M}/u.test(char)) sum += LETTER.test(before) ? 1 : -4;
    else if (/[“”„‘’«»‹›–—… ]/.test(char)) sum += 0.5;
    else sum -= inWord ? 4 : 1;
  });
  return count === 0 ? 0 : sum / count;
}

const isSpecialLetter = (char: string) => char >= '\u0080' && LETTER.test(char);

const SCRIPT_GROUPS = [
  /\p{Script=Latin}/u, /\p{Script=Cyrillic}/u, /\p{Script=Greek}/u, /\p{Script=Arabic}/u, /\p{Script=Hebrew}/u,
  /\p{Script=Thai}/u, /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Bopomofo}]/u,
];

function sameScript(a: string, b: string): boolean {
  return SCRIPT_GROUPS.every((group) => group.test(a) === group.test(b));
}

function previewsOf(bytes: Uint8Array): EncodingPreview[] {
  const sample = tellingSample(bytes);
  const seen = new Set<string>();
  return LEGACY.flatMap((encoding) => {
    // A sample may end in the middle of a two-byte character, hence the second try.
    const text = strictly(sample, encoding) ?? strictly(sample.subarray(0, -1), encoding);
    if (text === null || seen.has(text)) return [];
    seen.add(text);
    return [{ encoding, text: text.slice(0, PREVIEW_LENGTH).trim(), score: plausibility(text) }];
  })
    .sort((a, b) => b.score - a.score)
    // For a language with few speakers, the right one is often among many that look alike to us.
    .filter(({ score }, index, all) => index < PREVIEWS || (index < MOST_PREVIEWS && score > all[0]!.score - 0.25))
    .map(({ encoding, text }) => ({ encoding, text }));
}

export interface DecodeOptions {
  /** Chosen by the user; always obeyed. */
  encoding?: string | undefined;
  /** Named by the file itself. Used only when the bytes are not Unicode. */
  declared?: string | undefined;
}

/** The text, or previews to choose from when the encoding cannot be told from the bytes. */
export function decodeText(bytes: Uint8Array, { encoding, declared }: DecodeOptions = {}): DecodedText | EncodingPreview[] {
  if (encoding !== undefined) {
    try {
      const decoder = new TextDecoder(encoding);
      return { text: decoder.decode(bytes), encoding: decoder.encoding, warnings: [] };
    } catch {
      throw new ImportError('unknown-encoding', `The character encoding "${encoding}" is not known here.`);
    }
  }

  const [a, b, c] = bytes;
  const marked = a === 0xff && b === 0xfe ? 'utf-16le' : a === 0xfe && b === 0xff ? 'utf-16be' : null;
  const wide = marked ?? utf16WithoutMark(bytes);
  const wideText = wide === null ? null : lenient(bytes, wide);
  if (wideText !== null && !wideText.text.includes('\0')) return wideText;
  if (looksBinary(bytes)) {
    throw new ImportError(
      'not-text',
      'This file does not contain text. Open it in the program it came from and save it as .txt or .docx.',
    );
  }

  const utf8 = strictly(bytes, 'utf-8');
  if (utf8 !== null) return { text: utf8, encoding: 'utf-8', warnings: lossWarning(utf8) };

  // A few broken characters in an otherwise sound file, or a cut-off last one. In other encodings,
  // hardly any special character happens to be right in UTF-8.
  const repaired = lenient(bytes, 'utf-8');
  const { broken, special } = countSpecial(repaired.text);
  if ((a === 0xef && b === 0xbb && c === 0xbf) || special >= 5 * broken) return repaired;

  if (declared !== undefined) {
    const text = strictly(bytes, declared);
    if (text !== null) return { text, encoding: new TextDecoder(declared).encoding, warnings: [] };
  }
  return previewsOf(bytes);
}

/** Counted by hand, because a list of all matches in a large file would fill the memory. */
function countSpecial(text: string): { broken: number; special: number } {
  let broken = 0;
  let special = 0;
  for (let i = 0; i < text.length; i++) {
    const unit = text.charCodeAt(i);
    if (unit === 0xfffd) broken++;
    else if (unit > 0x7f) special++;
  }
  return { broken, special };
}

function lenient(bytes: Uint8Array, encoding: string): DecodedText {
  const text = decode(bytes, encoding, false);
  return { text, encoding, warnings: lossWarning(text) };
}

function lossWarning(text: string): string[] {
  const lost = countSpecial(text).broken;
  if (lost === 0) return [];
  return [`${lost} ${lost === 1 ? 'character is' : 'characters are'} damaged in this file and shown as \ufffd.`];
}
