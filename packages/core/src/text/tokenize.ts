import type { CleanSettings, LanguageSettings } from '../types.ts';
import { characterTable } from './characters.ts';
import { scanWords } from './scan.ts';
import { wordCleaner } from './words.ts';

export interface Token {
  /** Where the word stands in the text, half open. */
  start: number;
  end: number;
  /** The word as it is spelled: ignored marks removed, apostrophes unified. */
  word: string;
  /** True where every word gets a capital, so that a capital here says nothing. */
  sentenceStart: boolean;
}

/**
 * The words of a text, in order. The rules are in docs/ARCHITECTURE.md, "Text and words".
 * Look-alike letters are repaired only when `clean.fixMixedScripts` is on.
 */
export function* tokenize(
  text: string,
  language: LanguageSettings,
  clean?: Pick<CleanSettings, 'fixMixedScripts'>,
): Generator<Token, void, undefined> {
  const cleanWord = wordCleaner(language, clean?.fixMixedScripts ?? false);
  const spans: number[] = [];
  scanWords(text, characterTable(language), (start, end, sentenceStart) => {
    spans.push(start, end, sentenceStart ? 1 : 0);
  });
  for (let i = 0; i < spans.length; i += 3) {
    const start = spans[i]!;
    const end = spans[i + 1]!;
    yield { start, end, word: cleanWord(text.slice(start, end)), sentenceStart: spans[i + 2] === 1 };
  }
}
