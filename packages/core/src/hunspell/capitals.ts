import { createChecker } from '@spellseed/checker';
import { APOSTROPHES } from '../text/characters.ts';
import type { LanguageSettings } from '../types.ts';
import { lowerCase, titleCase, upperCase } from '../util.ts';

const LEADING_APOSTROPHE = new RegExp(`^[${APOSTROPHES}]+(?=\\p{L})`, 'u');

/**
 * How readers write a word at the start of a sentence and in a headline, where that is more than Hunspell can work
 * out by itself. Its tables of capitals end at Unicode 4.1 and pair single letters only, so without help it underlines
 * "ɄLA" although "ʉla" is in the list. Returns nothing for the great majority of words.
 */
export function capitalHelper(language: Pick<LanguageSettings, 'casing' | 'tag'>): (word: string) => string[] {
  const { casing, tag } = language;
  if (casing === 'none') return () => [];
  const isUnknown = unknownCapitals(casing);
  // The ligature և opens up in capitals, to ԵՎ in the reformed spelling and to ԵՒ in the classical one.
  const openLigature = /^hyw\b/i.test(tag) ? 'եւ' : 'եվ';

  return (word) => {
    const small = lowerCase(word, casing);
    const isPlain = word === small || word === titleCase(small, casing);
    // "IsiZulu" for "isiZulu" at the start of a sentence. Hunspell knows only ISIZULU.
    let needsHelp = !isPlain || isUnknown(word);
    // Hunspell mixes up the bytes of İSTANBUL and of capitals around an apostrophe.
    if (casing === 'turkic') needsHelp ||= word.startsWith('İ') || word.includes("'");
    // Hawaiian ʻokina begins a sentence as ʻOkina, English 'tis as 'Tis.
    const mark = LEADING_APOSTROPHE.exec(word)?.[0] ?? '';
    needsHelp ||= mark !== '';
    const isGreek = /\p{Script=Greek}/u.test(word);
    if (!needsHelp && !isGreek) return [];

    const opened = word.replaceAll('և', openLigature);
    const title = word.startsWith('և') ? titleCase(openLigature, casing) + word.slice(1) : titleCase(word, casing);
    const capitals = upperCase(opened, casing).normalize('NFC');
    const forms = [title.normalize('NFC'), capitals];
    if (mark !== '') forms.push(mark + titleCase(word.slice(mark.length), casing).normalize('NFC'));
    if (isGreek) forms.push(withoutGreekAccents(capitals));
    return forms;
  };
}

/** Greek headlines have no accents: λόγος, ΛΟΓΟΣ. Only the two dots stay. */
function withoutGreekAccents(capitals: string): string {
  return capitals.normalize('NFD').replace(/[\u0300\u0301\u0313\u0314\u0342\u0345]/g, '').normalize('NFC');
}

/** Answers whether a word has a letter whose capital Hunspell does not know, by trying each letter once. */
function unknownCapitals(casing: 'default' | 'turkic'): (word: string) => boolean {
  const answers = new Map<string, boolean>();
  const lang = casing === 'turkic' ? 'LANG tr_TR\n' : '';
  const isUnknown = (letter: string) => {
    const small = lowerCase(letter, casing);
    const [atStart, inside] = [`${small}a`, `a${small}a`];
    const hunspell = createChecker(`SET UTF-8\nFLAG num\n${lang}BREAK 0\n`, `2\n${atStart}\n${inside}\n`);
    return !hunspell.check(titleCase(atStart, casing)) || !hunspell.check(upperCase(inside, casing));
  };
  return (word) => {
    for (const letter of word) {
      if (letter < '\x80') continue;
      let answer = answers.get(letter);
      if (answer === undefined) answers.set(letter, (answer = isUnknown(letter)));
      if (answer) return true;
    }
    return false;
  };
}
