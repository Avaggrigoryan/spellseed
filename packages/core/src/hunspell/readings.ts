import { plausibility } from '../import/encoding.ts';
import { DEFAULT_ENCODING, decoderFor, encoderFor } from './encoding.ts';
import type { HunspellModel } from './format.ts';

/** Words of a dictionary as they look when its letters are stored in this way. */
export interface EncodingReading {
  /** As it stands behind SET. */
  encoding: string;
  words: string[];
}

/**
 * The old encodings that Hunspell itself has a table for. What it assumes by itself comes first, then the most widespread:
 * that order decides between two that fit equally well.
 */
const ENCODINGS = [
  DEFAULT_ENCODING, 'ISO8859-2', 'microsoft-cp1251', 'KOI8-R', 'KOI8-U', 'ISO8859-9', 'ISO8859-7', 'ISO8859-8', 'ISO8859-15', 'ISO8859-13',
  'ISO8859-3', 'ISO8859-4', 'ISO8859-5', 'ISO8859-6', 'ISO8859-10', 'ISO8859-14', 'TIS620-2533',
];
const WORDS = 12;
const MOST_WORDS = 24;

/** Words that tell the encodings apart: together they have as many different special letters as possible. */
function tellingWords({ affixes, entries }: HunspellModel): string[] {
  const seen = new Set<string>();
  const telling: string[] = [];
  const others: string[] = [];
  const pieces = affixes.flatMap(({ rules }) => rules.map(({ add }) => add));
  for (const word of new Set([...entries.map((entry) => entry.word), ...pieces])) {
    const special = [...word].filter((char) => char >= '\u0080');
    if (special.length === 0) continue;
    if (special.some((char) => !seen.has(char)) && telling.length < MOST_WORDS) telling.push(word);
    else if (others.length < WORDS) others.push(word);
    for (const char of special) seen.add(char);
  }
  return [...telling, ...others].slice(0, Math.max(WORDS, telling.length));
}

/**
 * For a dictionary that does not name its encoding: the same words in every way Hunspell can read them, first the one
 * it assumes, then the most likely ones. Only somebody who knows the language can tell which is right.
 */
export function encodingReadings(model: HunspellModel): EncodingReading[] {
  const encode = encoderFor(DEFAULT_ENCODING);
  const bytes = tellingWords(model).map((word) => encode(word)!);
  const seen = new Set<string>();
  const [assumed, ...others] = ENCODINGS.flatMap((encoding) => {
    const decoder = decoderFor(encoding);
    const words = bytes.map((word) => decoder.decode(word));
    const text = words.join(' ');
    if (seen.has(text) || (encoding !== DEFAULT_ENCODING && /[\ufffd\p{Cc}\p{Cn}]/u.test(text))) return [];
    seen.add(text);
    return [{ encoding, words, score: plausibility(text) }];
  });
  return [assumed!, ...others.sort((a, b) => b.score - a.score)].map(({ encoding, words }) => ({ encoding, words }));
}
