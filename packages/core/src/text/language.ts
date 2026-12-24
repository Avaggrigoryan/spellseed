import type { LanguageSettings } from '../types.ts';

/** Scripts whose readers tell capitals from small letters. Georgian and Cherokee have a second set of
 *  letters in Unicode, but everyday writing uses one, so they are not here. */
const SCRIPTS_WITH_CAPITALS = new Set([
  'Latn', 'Cyrl', 'Grek', 'Armn', 'Copt', 'Glag', 'Adlm', 'Osge', 'Dsrt', 'Vith', 'Hung', 'Wara', 'Medf', 'Gara', 'Berf',
]);

const RIGHT_TO_LEFT = new Set([
  'Arab', 'Aran', 'Hebr', 'Syrc', 'Thaa', 'Nkoo', 'Adlm', 'Rohg', 'Mand', 'Samr', 'Mend', 'Yezi', 'Hung', 'Gara',
]);

/** Written without spaces between words, so a word list cannot be cut out of running text. */
const WITHOUT_SPACES = new Set([
  'Thai', 'Laoo', 'Khmr', 'Mymr', 'Hani', 'Hans', 'Hant', 'Hira', 'Kana', 'Hrkt', 'Jpan', 'Bopo', 'Tibt',
  'Lana', 'Tale', 'Talu', 'Java', 'Bali',
]);

const TURKIC_CAPITALS = new Set(['tr', 'az', 'crh', 'tt', 'kk', 'gag']);

const TATWEEL = '\u0640';
const HARAKAT = '\u064b\u064c\u064d\u064e\u064f\u0650\u0651\u0652\u0670';
/** In these languages the vowel signs of Arabic script are ordinary spelling, not an aid for learners. */
const VOWEL_SIGNS_ARE_SPELLING = new Set(['ks', 'ha', 'ff', 'wo', 'mnk', 'sw']);

/** The marks between U+0591 and U+05C7. The maqaf and other punctuation in that range are not marks. */
const HEBREW_POINTS = Array.from({ length: 0x05c7 - 0x0591 + 1 }, (_, i) => String.fromCodePoint(0x0591 + i))
  .filter((char) => /\p{M}/u.test(char))
  .join('');

const ARMENIAN_INTONATION = '\u055b\u055c\u055e';
const NKO_LAJANYALAN = '\u07fa';

/** Languages whose glottal stop has a letter of its own in the standard spelling. */
const GLOTTAL_LETTER: Record<string, string> = {
  haw: 'ʻ', sm: 'ʻ', to: 'ʻ', ty: 'ʻ', rap: 'ꞌ', nv: 'ʼ',
};

/** Languages with common words that start or end with an apostrophe: 'n, ta', 'yan, la', ja'. */
const APOSTROPHE_AT_EDGES = new Set([
  'af', 'mt', 'ha', 'so', 'ch', 'nap', 'yua', 'quc', 'kek', 'cak', 'mam', 'tzo', 'tzh',
]);

/** Characters that stand between the letters of a word, in addition to ' and -. */
const EXTRA_WORD_CHARS: Record<string, string> = {
  ca: '·', oc: '·', moh: ':', ood: ':',
};

interface TagParts {
  tag: string;
  language: string;
  script: string;
}

/** Languages the standard folds into a larger one, such as Northern Kurdish (kmr) into Kurdish (ku). Their
 *  speakers asked for their own language, and programs know it by that code. */
const KEPT_AS_GIVEN = new Set(
  ('als arb ayr azj bcc bcl bxr cmn cnr dgo dhd ekk fat gaz gom gug khk kmr knc lvs npi ory pbu pes plt pnb prs quz ' +
    'rmy spy src swc swh ttq tw twi uzn xpe ydd zsm').split(' '),
);

/** Null when `tag` is not a well-formed BCP 47 tag. "az_Latn" is understood as "az-Latn". */
function readTag(tag: string): TagParts | null {
  try {
    const given = tag.trim().replaceAll('_', '-');
    const locale = new Intl.Locale(given);
    const code = given.split('-', 1)[0]!.toLowerCase();
    return {
      tag: KEPT_AS_GIVEN.has(code) ? new Intl.Locale(`und${given.slice(code.length)}`).toString().replace('und', code) : locale.toString(),
      language: locale.language,
      // Tags for languages the browser has never heard of carry no script. Most new spellings are Latin.
      script: locale.maximize().script ?? 'Latn',
    };
  } catch {
    return null;
  }
}

export function isLanguageTag(tag: string): boolean {
  return readTag(tag) !== null;
}

/** The primary language of a tag: "az" for "az-Arab". Empty when the tag is not well formed. */
export function languageOfTag(tag: string): string {
  return readTag(tag)?.language ?? '';
}

/** ISO 15924 code of the script a language is normally written in; "Latn" when nothing is known. */
export function scriptOfTag(tag: string): string {
  return readTag(tag)?.script ?? 'Latn';
}

export function isWrittenWithoutSpaces(tag: string): boolean {
  return WITHOUT_SPACES.has(scriptOfTag(tag));
}

export type WritingFit = { fit: 'good'; reason: 'words-have-spaces' } | { fit: 'poor'; reason: 'no-spaces' };

/** Whether this way of making a spell checker can work for how the language is written. */
export function writingFit(tag: string): WritingFit {
  return isWrittenWithoutSpaces(tag)
    ? { fit: 'poor', reason: 'no-spaces' }
    : { fit: 'good', reason: 'words-have-spaces' };
}

function names(fullTag: string): { name: string; englishName?: string } {
  // Codes for private use say nothing about the language, and Intl refuses to look them up.
  const tag = fullTag.replace(/(^|-)x-.*$/i, '');
  if (/^(|mis|mul|und|zxx|q[a-t][a-z])(-|$)/i.test(tag)) return { name: fullTag };
  // Without this check a language the browser does not know would be named in the user's own language.
  const own =
    Intl.DisplayNames.supportedLocalesOf(tag).length > 0
      ? new Intl.DisplayNames([tag], { type: 'language', fallback: 'none' }).of(tag)
      : undefined;
  const english = new Intl.DisplayNames(['en'], { type: 'language', fallback: 'none' }).of(tag);
  const name = own ?? english ?? fullTag;
  return english === undefined ? { name } : { name, englishName: english };
}

function ignoredMarks(language: string, script: string): string {
  switch (script) {
    case 'Armn':
      return ARMENIAN_INTONATION;
    case 'Arab':
    case 'Aran':
      return VOWEL_SIGNS_ARE_SPELLING.has(language) ? TATWEEL : HARAKAT + TATWEEL;
    case 'Syrc':
      return TATWEEL;
    case 'Hebr':
      // Yiddish spelling needs its points: אַ and אָ are different letters.
      return language === 'yi' ? '' : HEBREW_POINTS;
    case 'Nkoo':
      return NKO_LAJANYALAN;
    default:
      return '';
  }
}

/**
 * A starting point for a language, to be adjusted by someone who knows it.
 * Throws a RangeError when `tag` is not a language tag.
 */
export function defaultLanguage(tag: string): LanguageSettings {
  const parts = readTag(tag);
  if (parts === null) throw new RangeError(`"${tag}" is not a language tag. Examples: "lad", "sme", "az-Arab".`);
  const { language, script } = parts;

  const glottal = script === 'Latn' ? GLOTTAL_LETTER[language] : undefined;
  const apostrophe = glottal ?? "'";
  let wordChars = `${apostrophe}-`;
  if (script === 'Latn') wordChars += EXTRA_WORD_CHARS[language] ?? '';
  // Hebrew abbreviations: צה״ל, also typed צה"ל.
  if (script === 'Hebr') wordChars += '"״׳';

  let casing: LanguageSettings['casing'] = 'none';
  if (SCRIPTS_WITH_CAPITALS.has(script)) {
    casing = script === 'Latn' && TURKIC_CAPITALS.has(language) ? 'turkic' : 'default';
  }

  return {
    tag: parts.tag,
    ...names(parts.tag),
    direction: RIGHT_TO_LEFT.has(script) ? 'rtl' : 'ltr',
    wordChars,
    edgeChars: glottal ?? (script === 'Latn' && APOSTROPHE_AT_EDGES.has(language) ? apostrophe : ''),
    ignoreChars: ignoredMarks(language, script),
    apostrophe,
    casing,
    splitAtHyphen: true,
  };
}
