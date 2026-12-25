import { lettersOf, wordKey, type LanguageSettings } from '@spellseed/core';
import { UserText } from '../../../ui/index.ts';
import { codeOf, isInvisible, visible } from './names.ts';

/** One character, large. */
export function Glyph({ char, language }: { char: string; language: LanguageSettings }) {
  return (
    <span class="glyph">
      {isInvisible(char) ? <code>{codeOf(char)}</code> : <UserText language={language} size="plain">{visible(char)}</UserText>}
    </span>
  );
}

/** Words that show where a character stands, with the marker on it. */
export function Examples({ words, chars, language }: { words: readonly string[]; chars: readonly string[]; language: LanguageSettings }) {
  const wanted = new Set(chars);
  return (
    <ul class="row letter-examples">
      {words.map((word) => (
        <li key={word}>
          <UserText language={language}>
            {piecesOf(word, wanted, language).map(({ text, isWanted }, index) => (isWanted ? <mark key={index}>{text}</mark> : text))}
          </UserText>
        </li>
      ))}
    </ul>
  );
}

/** Marks one letter at a time, or one sign when it is not a letter by itself. */
export function piecesOf(word: string, wanted: ReadonlySet<string>, { casing }: LanguageSettings): { text: string; isWanted: boolean }[] {
  const isWanted = (letter: string) => wanted.has(letter) || wanted.has(wordKey(letter, casing));
  return lettersOf(word).map((letter) => ({ text: letter, isWanted: isWanted(letter) || [...letter].some((part) => wanted.has(part)) }));
}
