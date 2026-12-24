import type { LanguageSettings } from '../../src/types.ts';

/**
 * The tokenizer's rules written down a second time, as regular expressions and without any thought
 * for speed. The real scanner has to give the same words. Addresses are not covered here.
 */
export interface ReferenceToken {
  start: number;
  end: number;
  sentenceStart: boolean;
}

const APOSTROPHES = [..."'’‘ʼʻ`´′ꞌꞋ"];
const LINE_ENDS = '\\n\\v\\f\\r\\u0085\\u2028\\u2029';
const QUOTES = '\\p{Quotation_Mark}`´';
const isLetterOrMark = (char: string) => /[\p{L}\p{M}]/u.test(char);

const set = (chars: Iterable<string>) => [...chars].map((char) => `\\u{${char.codePointAt(0)!.toString(16)}}`).join('');

export function referenceTokens(text: string, language: LanguageSettings): ReferenceToken[] {
  const { apostrophe } = language;
  const edge = new Set([...language.edgeChars]);
  const inner = new Set([...language.wordChars]);
  if (apostrophe !== null) {
    const group = [...APOSTROPHES, apostrophe];
    if (group.some((char) => edge.has(char))) group.forEach((char) => edge.add(char));
    else if (/\p{L}/u.test(apostrophe) || group.some((char) => inner.has(char))) group.forEach((char) => inner.add(char));
  }
  for (const chars of [edge, inner]) for (const char of chars) if (isLetterOrMark(char)) chars.delete(char);
  for (const char of edge) inner.add(char);

  const ignored = set([...language.ignoreChars, '\u00ad', '\u2060', '\ufeff', '\u200b']);
  const none = '(?!)';
  const oneOf = (chars: Set<string>) => (chars.size === 0 ? none : `[${set(chars)}]`);
  const letter = `(?:(?![${ignored}])\\p{L})`;
  const mark = `(?:(?![${ignored}])\\p{M})`;
  const joiner = '[\\u180e\\u200c\\u200d]';
  const word = new RegExp(
    `(?:${oneOf(edge)}(?=${letter}))?${letter}` +
      `(?:[\\p{L}\\p{M}${ignored}]|${oneOf(inner)}(?=${letter})|${joiner}+(?=${letter}|${mark}))*` +
      `(?:${oneOf(edge)}|(?<=${mark})\\u200d)?`,
    'gu',
  );

  const tokens: ReferenceToken[] = [];
  /** End of the last word-like run or comma; what follows it decides about the sentence start. */
  let boundary = 0;
  let afterPause = false;
  for (const { index: start, 0: surface } of text.matchAll(word)) {
    const end = start + surface.length;
    for (let i = start - 1; i >= boundary; i--) {
      if (/[,;:،؛፣፤፥、՝]/.test(text[i]!) && !inner.has(text[i]!)) {
        boundary = i + 1;
        afterPause = true;
        break;
      }
    }
    const between = text.slice(boundary, start);
    const sentenceStart =
      boundary === 0 ||
      new RegExp(`[${LINE_ENDS}]`, 'u').test(between) ||
      [...between].some((char) => /[\p{Sentence_Terminal}…]/u.test(char) && !inner.has(char)) ||
      (afterPause && new RegExp(`(?:^|[,;:،؛፣፤፥、՝])[^\\S\\ufeff${LINE_ENDS}]+[${QUOTES}]`, 'u').test(between));
    const touchesDigit = /\p{Nd}$/u.test(text.slice(0, start)) || /^\p{Nd}/u.test(text.slice(end));
    const letters = [...surface].filter((char) => /\p{L}/u.test(char) && !language.ignoreChars.includes(char));
    const isWord = letters.some((char) => !APOSTROPHES.includes(char));
    if (!touchesDigit && isWord && surface.length <= 99) tokens.push({ start, end, sentenceStart });
    boundary = end;
    afterPause = false;
  }
  return tokens;
}
