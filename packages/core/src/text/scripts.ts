import { compareWords } from '../util.ts';

/**
 * Scripts by ISO 15924 code. The names that `\p{Script=…}` understands are fixed by Unicode, so a
 * script missing here only means its letters are reported as "Zzzz".
 */
const SCRIPTS: Record<string, string> = {
  Latn: 'Latin', Cyrl: 'Cyrillic', Grek: 'Greek', Arab: 'Arabic', Hebr: 'Hebrew', Armn: 'Armenian',
  Geor: 'Georgian', Ethi: 'Ethiopic', Deva: 'Devanagari', Beng: 'Bengali', Guru: 'Gurmukhi',
  Gujr: 'Gujarati', Orya: 'Oriya', Taml: 'Tamil', Telu: 'Telugu', Knda: 'Kannada', Mlym: 'Malayalam',
  Sinh: 'Sinhala', Thai: 'Thai', Laoo: 'Lao', Khmr: 'Khmer', Mymr: 'Myanmar', Tibt: 'Tibetan',
  Hani: 'Han', Hira: 'Hiragana', Kana: 'Katakana', Hang: 'Hangul', Bopo: 'Bopomofo', Yiii: 'Yi',
  Mong: 'Mongolian', Cher: 'Cherokee', Cans: 'Canadian_Aboriginal', Tfng: 'Tifinagh', Nkoo: 'Nko',
  Adlm: 'Adlam', Syrc: 'Syriac', Thaa: 'Thaana', Copt: 'Coptic', Vaii: 'Vai', Bamu: 'Bamum',
  Olck: 'Ol_Chiki', Mtei: 'Meetei_Mayek', Cakm: 'Chakma', Java: 'Javanese', Bali: 'Balinese',
  Sund: 'Sundanese', Bugi: 'Buginese', Batk: 'Batak', Cham: 'Cham', Lana: 'Tai_Tham', Tale: 'Tai_Le',
  Talu: 'New_Tai_Lue', Tavt: 'Tai_Viet', Lepc: 'Lepcha', Limb: 'Limbu', Sylo: 'Syloti_Nagri',
  Saur: 'Saurashtra', Kali: 'Kayah_Li', Lisu: 'Lisu', Plrd: 'Miao', Hmng: 'Pahawh_Hmong',
  Hmnp: 'Nyiakeng_Puachue_Hmong', Osge: 'Osage', Mand: 'Mandaic', Samr: 'Samaritan', Rohg: 'Hanifi_Rohingya',
  Yezi: 'Yezidi', Wara: 'Warang_Citi', Mroo: 'Mro', Gonm: 'Masaram_Gondi', Gong: 'Gunjala_Gondi',
  Bass: 'Bassa_Vah', Mend: 'Mende_Kikakui', Osma: 'Osmanya', Vith: 'Vithkuqi', Elba: 'Elbasan',
  Glag: 'Glagolitic', Runr: 'Runic', Ogam: 'Ogham', Goth: 'Gothic', Dsrt: 'Deseret', Hung: 'Old_Hungarian',
};

const SCRIPT_TESTS = Object.entries(SCRIPTS).map(
  ([code, name]) => [code, new RegExp(`^\\p{Script=${name}}`, 'u')] as const,
);

/** Belongs to no script of its own: accents and all other marks, ʼ, ʻ, punctuation. */
export const NO_SCRIPT = 'Zyyy';

const known = new Map<string, string>();

/** The ISO 15924 code of one character's script. */
export function scriptOf(char: string): string {
  let script = known.get(char);
  if (script === undefined) {
    script = /^[\p{Script=Common}\p{Script=Inherited}\p{M}]/u.test(char)
      ? NO_SCRIPT
      : (SCRIPT_TESTS.find(([, test]) => test.test(char))?.[0] ?? 'Zzzz');
    known.set(char, script);
  }
  return script;
}

/** Japanese and Korean mix these in ordinary writing. */
const EAST_ASIAN = new Set(['Hani', 'Hira', 'Kana', 'Hang', 'Bopo']);

/** How many letters of each script a text has. */
export function scriptCounts(text: string): Map<string, number> {
  const counts = new Map<string, number>();
  for (const char of text) {
    const script = scriptOf(char);
    if (script === NO_SCRIPT) continue;
    const name = EAST_ASIAN.has(script) ? 'Hani' : script;
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return counts;
}

/** The script with the most letters; ties go to the first by name, so the answer never depends on order. */
export function leadingScript(counts: ReadonlyMap<string, number>): string | undefined {
  let best: string | undefined;
  for (const [script, count] of counts) {
    const top = best === undefined ? -1 : counts.get(best)!;
    if (count > top || (count === top && compareWords(script, best!) < 0)) best = script;
  }
  return best;
}

/**
 * Letters that look the same, or nearly so, in two scripts: Latin first, its double second.
 * They get mixed when a keyboard layout is switched half way, or by scanning software.
 * Rare Cyrillic letters with a Latin shape (ѕ ԁ ԛ ԝ) are left out: next to Cyrillic, a Latin s or w
 * is nearly always part of a foreign name or abbreviation.
 */
const PAIRS: Record<string, string> = {
  Cyrl:
    'aа cс eе iі jј oо pр xх yу hһ kк mм tт əә æӕ ɵө ʒӡ ɛԑ ' +
    'AА BВ CС EЕ HН IІ JЈ KК MМ OО PР TТ XХ YУ ƏӘ ÆӔ ƟӨ ƷӠ ƐԐ',
  Grek: 'aα iι kκ oο pρ uυ vν AΑ BΒ EΕ HΗ IΙ KΚ MΜ NΝ OΟ PΡ TΤ XΧ YΥ ZΖ',
  Armn: 'gց hհ jյ nո oօ qզ uս OՕ SՏ UՍ',
};

/** One-way doubles: West African and Berber letters that people pick from the Greek keyboard. */
const GREEK_AS_LATIN: [string, string][] = [
  ['ε', 'ɛ'], ['γ', 'ɣ'], ['Γ', 'Ɣ'], ['Σ', 'Ɛ'],
];

const toLatin = new Map<string, string>(GREEK_AS_LATIN);
const fromLatin = new Map<string, Map<string, string>>();
for (const [script, pairs] of Object.entries(PAIRS)) {
  const own = new Map<string, string>();
  for (const pair of pairs.split(' ')) {
    const [latin, other] = [...pair] as [string, string];
    own.set(latin, other);
    toLatin.set(other, latin);
  }
  fromLatin.set(script, own);
}

/**
 * Caucasian languages write Ӏ (palochka), which few keyboards have. People type Latin I or l, or the
 * Ukrainian І, instead.
 */
const PALOCHKA_LANGUAGES = new Set(['abq', 'ady', 'agx', 'av', 'ce', 'dar', 'inh', 'kbd', 'lbe', 'lez', 'rut', 'tab', 'tkr']);
export const PALOCHKA = 'Ӏ';
/** Its small form came late to Unicode, and hardly any font shows a difference. Texts have both for the same letter. */
export const SMALL_PALOCHKA = '\u04cf';
export const PALOCHKA_STAND_INS = 'IilІі';

export function usesPalochka(tag: string): boolean {
  return PALOCHKA_LANGUAGES.has(tag.split('-')[0]!.toLowerCase());
}

/** The letter of `script` that looks like `char`, if there is one. `char` is a single code point. */
export function lookAlike(char: string, script: string, palochka: boolean): string | undefined {
  if (palochka && script === 'Cyrl' && PALOCHKA_STAND_INS.includes(char)) return PALOCHKA;
  if (script === 'Latn') return toLatin.get(char);
  const latin = scriptOf(char) === 'Latn' ? char : toLatin.get(char);
  return latin === undefined ? undefined : fromLatin.get(script)?.get(latin);
}

/**
 * `word` with every stray letter swapped for its double in `script`. Null when a letter has none, or
 * when more than `longestRun` strays stand together.
 */
function rewrite(word: string, script: string, longestRun: number, palochka: boolean): string | null {
  let out = '';
  let run = 0;
  // Taken apart first, so that Latin ë finds Cyrillic ё by its base letter.
  for (const char of word.normalize('NFD')) {
    const own = scriptOf(char);
    if (own === script) run = 0;
    if (own === NO_SCRIPT || (own === script && !(palochka && PALOCHKA_STAND_INS.includes(char)))) {
      out += char;
      continue;
    }
    const twin = lookAlike(char, script, palochka);
    if (twin === undefined || ++run > longestRun) return null;
    out += twin;
  }
  return out.normalize('NFC');
}

/**
 * Repairs a word whose letters come from two scripts, if all strays have a double in the other one;
 * a word that cannot be repaired whole stays as it is. The language's own script is tried first, then
 * the one with most letters: Ossetian "æмæ", typed with a Latin æ, has more Latin letters than
 * Cyrillic ones. Two or more of the language's own letters in a row are never changed away: "SMSка"
 * is a foreign word with an ending, not a slip.
 */
export function repairMixedScripts(word: string, languageScript: string, palochka: boolean): string {
  const counts = scriptCounts(word);
  if (counts.size < 2 && !(palochka && counts.has('Cyrl'))) return word;
  const order = [...counts.keys()].sort(
    (a, b) =>
      Number(b === languageScript) - Number(a === languageScript) ||
      counts.get(b)! - counts.get(a)! ||
      compareWords(a, b),
  );
  for (const script of order) {
    const repaired = rewrite(word, script, script === languageScript ? Infinity : 1, palochka);
    if (repaired !== null) return repaired;
  }
  return word;
}
