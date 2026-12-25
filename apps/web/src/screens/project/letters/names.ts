import { locale, t, type Key } from '../../../i18n/index.ts';

/** Signs that are hard to see, or hard to tell apart, and what people call them. */
const NAMES: Record<string, Key> = {
  '\u0300': 'letters.name_grave', '\u0301': 'letters.name_acute', '\u0302': 'letters.name_circumflex', '\u0303': 'letters.name_tilde',
  '\u0304': 'letters.name_macron', '\u0306': 'letters.name_breve', '\u0307': 'letters.name_dotAbove', '\u0308': 'letters.name_twoDots',
  '\u030a': 'letters.name_ring', '\u030b': 'letters.name_doubleAcute', '\u030c': 'letters.name_caron', '\u030d': 'letters.name_lineAbove',
  '\u030f': 'letters.name_doubleGrave', '\u0323': 'letters.name_dotBelow', '\u0324': 'letters.name_twoDotsBelow',
  '\u0327': 'letters.name_cedilla', '\u0328': 'letters.name_ogonek', '\u0329': 'letters.name_lineBelow', '\u032d': 'letters.name_circumflexBelow',
  '\u0330': 'letters.name_tildeBelow', '\u0331': 'letters.name_macronBelow',
  '\u064b': 'letters.name_fathatan', '\u064c': 'letters.name_dammatan', '\u064d': 'letters.name_kasratan', '\u064e': 'letters.name_fatha',
  '\u064f': 'letters.name_damma', '\u0650': 'letters.name_kasra', '\u0651': 'letters.name_shadda', '\u0652': 'letters.name_sukun',
  '\u0657': 'letters.name_turnedDamma', '\u065c': 'letters.name_vowelDotBelow', '\u0670': 'letters.name_smallAlef', '\u0640': 'letters.name_tatweel',
  '\u055b': 'letters.name_armenianStress', '\u055c': 'letters.name_armenianExclamation', '\u055e': 'letters.name_armenianQuestion',
  "'": 'letters.name_straightApostrophe', '\u2019': 'letters.name_curlyApostrophe', '\u2018': 'letters.name_openingQuote',
  '\u02bc': 'letters.name_letterApostrophe', '\u02bb': 'letters.name_okina', '`': 'letters.name_backtick', '\u00b4': 'letters.name_freeAccent',
  '\u2032': 'letters.name_prime', '\u02b9': 'letters.name_letterPrime', '\ua78c': 'letters.name_saltillo', '\ua78b': 'letters.name_saltillo',
  '-': 'letters.name_hyphen', '\u2010': 'letters.name_hyphen', '\u2011': 'letters.name_fixedHyphen', '\u00b7': 'letters.name_middleDot',
  '\u200c': 'letters.name_nonJoiner', '\u200d': 'letters.name_joiner', '\u180e': 'letters.name_mongolianSeparator',
};

export function nameOf(char: string): string | undefined {
  const key = NAMES[char];
  return key && t(key);
}

/** For signs that can hardly be told apart by looking at them: one without a name is called by its code. */
export const nameOrCode = (char: string): string => nameOf(char) ?? codeOf(char);

/** "U+0301", or several for a letter with accents that has no code of its own. */
export function codeOf(char: string): string {
  return Array.from(char, (part) => `U+${part.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')}`).join(' ');
}

/** "Cyrillic", for a code like "Cyrl". */
export function scriptName(code: string): string {
  return new Intl.DisplayNames(locale.value, { type: 'script' }).of(code) ?? code;
}

export const isInvisible = (char: string) => /^[\u180e\u200c\u200d]/.test(char);

/** How a character can be seen on its own: a mark needs something to stand on. */
export const visible = (char: string) => (/^\p{M}/u.test(char) ? `◌${char}` : char);
