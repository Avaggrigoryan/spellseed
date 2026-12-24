import type { LanguageSettings } from '../types.ts';
import { APOSTROPHES, INVISIBLE, ZERO_WIDTH_SPACE } from './characters.ts';
import { scriptOfTag } from './language.ts';
import { repairMixedScripts, usesPalochka } from './scripts.ts';

function characterClass(chars: Iterable<string>): string {
  return `[${Array.from(chars, (char) => `\\u{${char.codePointAt(0)!.toString(16)}}`).join('')}]`;
}

/**
 * Returns a function that turns a word as it stands in the text into the word as it is spelled:
 * ignored marks removed, apostrophes unified, stray look-alike letters repaired when asked, NFC.
 */
export function wordCleaner(language: LanguageSettings, fixMixedScripts: boolean): (surface: string) => string {
  const { apostrophe, wordChars, ignoreChars } = language;
  const ignored = new RegExp(characterClass([...ignoreChars, ...INVISIBLE, ZERO_WIDTH_SPACE]), 'gu');
  const variants =
    apostrophe === null ? [] : [...APOSTROPHES].filter((char) => char !== apostrophe && !wordChars.includes(char));
  const variant = variants.length > 0 ? new RegExp(characterClass(variants), 'gu') : null;
  const script = scriptOfTag(language.tag);
  const palochka = usesPalochka(language.tag);

  return (surface) => {
    let word = surface.replace(ignored, '');
    if (variant !== null) word = word.replace(variant, () => apostrophe!);
    if (fixMixedScripts) word = repairMixedScripts(word, script, palochka);
    // Removing a mark can bring a letter and an accent together that compose.
    return word.normalize('NFC');
  };
}
