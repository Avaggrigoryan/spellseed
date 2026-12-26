import { applyOp, irregularForms } from '../../src/patterns/ops.ts';
import { isRefused } from '../../src/review/index.ts';
import { wordCleaner } from '../../src/text/words.ts';
import type { Decision, LanguageSettings, Pattern, Project } from '../../src/types.ts';
import { lowerCase, seededRandom, titleCase, upperCase } from '../../src/util.ts';
import { language, project } from './helpers.ts';

/** Letters and habits of a way of writing, for inventing languages that look like it. */
interface Writing {
  letters: string;
  settings?: Partial<LanguageSettings>;
}

const WRITINGS: Writing[] = [
  { letters: 'a e i o s t r n' },
  { letters: "a e é ẹ ẹ́ ọ̀ n ŋ ɓ ' k", settings: { apostrophe: "'" } },
  { letters: 'a ı i ğ ş ö ü l r k', settings: { tag: 'tr', casing: 'turkic' } },
  { letters: "a ə i ı ñ ' q l", settings: { tag: 'crh', casing: 'turkic' } },
  { letters: 'а о ы ӊ х һ ә - т', settings: { tag: 'sah' } },
  { letters: 'к а ӏ хъ о гӏ', settings: { tag: 'av' } },
  { letters: 'ա բ գ և ո ւ ր', settings: { tag: 'hy', ignoreChars: '՛՜՞' } },
  { letters: 'α ά ε έ ο ς σ λ ϊ ΐ', settings: { tag: 'el' } },
  { letters: 'ß a s u ö e ʉ ƚ', settings: { tag: 'qab' } },
  { letters: 'ب ت س ا و ي ئ\u200cا پ', settings: { tag: 'ckb', direction: 'rtl', casing: 'none', ignoreChars: '\u064b\u064e\u0651\u0640' } },
  { letters: 'א ב ג ש ם ״ ל', settings: { tag: 'he', direction: 'rtl', casing: 'none', ignoreChars: '\u05b0\u05b7\u05bc', wordChars: '\'-"״׳' } },
  { letters: 'אַ אָ ב ל ן פֿ', settings: { tag: 'yi', direction: 'rtl', casing: 'none' } },
  { letters: '𞤢 𞤣 𞤤 𞤥 𞤮 𞤢𞥄', settings: { tag: 'ff-Adlm', direction: 'rtl' } },
  { letters: '𐓘 𐓚 𐓟 𐓤 𐓯', settings: { tag: 'osa' } },
  { letters: 'ა ბ გ დ ე', settings: { tag: 'ka', casing: 'none' } },
  { letters: 'ড় ক খ া ি ্য', settings: { tag: 'as', casing: 'none' } },
  { letters: 'ʻ a e i o u k ā', settings: { tag: 'haw', apostrophe: 'ʻ', wordChars: 'ʻ-', edgeChars: 'ʻ' } },
  { letters: 'a b 2 7 s -', settings: { tag: 'qac', wordChars: "'-27", splitAtHyphen: false } },
];

export interface Invented {
  project: Project;
  /** Every word the project accepts, worked out from its definition without any affix rule. */
  accepted: Set<string>;
  /** Makes a random word. */
  word: () => string;
  random: () => number;
}

export function invent(seed: number): Invented {
  const random = seededRandom(seed);
  const pick = <T>(items: readonly T[]): T => items[Math.floor(random() * items.length)]!;
  const chance = (share: number) => random() < share;
  const writing = WRITINGS[seed % WRITINGS.length]!;
  const settings = language(writing.settings);
  // Few letters per language, so that words, stems and endings run into each other all the time.
  const letters = writing.letters.split(' ').filter((_, i) => i === 0 || chance(0.6));
  const clean = wordCleaner(settings, false);

  const letterRun = (least: number, most: number) =>
    Array.from({ length: least + Math.floor(random() * (most - least + 1)) }, () => pick(letters)).join('');
  const dressed = (word: string) => {
    if (settings.casing === 'none' || chance(0.8)) return word;
    if (chance(0.6)) return titleCase(word, settings.casing).normalize('NFC');
    if (chance(0.5)) return upperCase(word, settings.casing).normalize('NFC');
    const at = Math.floor(random() * word.length);
    return (word.slice(0, at) + titleCase(word.slice(at), settings.casing)).normalize('NFC');
  };
  const word = () => {
    for (;;) {
      const made = clean(dressed(letterRun(1, 5)));
      if (/\p{L}/u.test(made)) return made;
    }
  };
  const edge = () => ({ strip: chance(0.3) ? letterRun(1, 1) : '', add: chance(0.9) ? letterRun(1, 2) : '' });
  const nothing = { strip: '', add: '' };

  const decisions: Decision[] = Array.from({ length: 3 + Math.floor(random() * 12) }, () => ({
    word: word(),
    verdict: chance(0.8) ? 'yes' : chance(0.7) ? 'no' : 'later',
    ...(chance(0.1) ? { noSuggest: true as const } : {}),
  }));
  const roots = [...decisions.map((decision) => decision.word), ...Array.from({ length: 5 }, word)];
  // Refused although both halves may be fine.
  for (let i = Math.floor(random() * 3); i > 0; i--) {
    decisions.push({ word: clean(`${dressed(pick(roots))}-${dressed(pick(roots))}`), verdict: 'no' });
  }
  const patterns = Array.from({ length: Math.floor(random() * 4) }, (): Partial<Pattern> => {
    const ops: Pattern['ops'] = [];
    if (chance(0.3)) {
      // A pattern in which every prefix goes with every suffix.
      const prefixes = Array.from({ length: 1 + Math.floor(random() * 2) }, edge);
      const suffixes = Array.from({ length: 1 + Math.floor(random() * 2) }, edge);
      for (const pre of [nothing, ...prefixes]) for (const suf of [nothing, ...suffixes]) ops.push({ pre, suf });
      ops.shift();
      // Or nearly every.
      if (chance(0.3)) ops.splice(Math.floor(random() * ops.length), 1);
    } else {
      for (let i = 1 + Math.floor(random() * 4); i > 0; i--) {
        const kind = random();
        ops.push(kind < 0.5 ? { pre: nothing, suf: edge() } : kind < 0.8 ? { pre: edge(), suf: nothing } : { pre: edge(), suf: edge() });
      }
    }
    const base = pick(roots);
    const members = [...new Set(Array.from({ length: 1 + Math.floor(random() * 5) }, () => pick(roots)))].map((member) => ({
      word: member,
      verdict: chance(0.9) ? ('yes' as const) : ('no' as const),
      except: chance(0.2) ? [Math.floor(random() * ops.length)] : [],
    }));
    return { ops, members, example: { base, forms: chance(0.3) ? [word()] : [] }, enabled: chance(0.9) };
  });
  const made = project({ language: settings, decisions, patterns });
  return { project: made, accepted: acceptedWords(made), word, random };
}

function acceptedWords(made: Project): Set<string> {
  const { decisions, language: settings, patterns } = made;
  const words = [...decisions.values()].filter(({ verdict }) => verdict === 'yes').map(({ word }) => word);
  const forms: (string | null)[] = [];
  for (const pattern of patterns) {
    if (!pattern.enabled) continue;
    forms.push(...irregularForms(pattern));
    for (const { word, verdict, except } of pattern.members) {
      if (verdict === 'yes') forms.push(word, ...pattern.ops.map((op, i) => (except.includes(i) ? null : applyOp(word, op))));
    }
  }
  const clean = wordCleaner(settings, false);
  const allowed = forms.filter((form) => form !== null).map(clean).filter((form) => !isRefused(form, made));
  return new Set([...words.map(clean), ...allowed].filter((word) => word !== '' && !isNumber(word)));
}

export const isNumber = (word: string) => /^[0-9]+([.,-][0-9]+)*$/.test(word);

/**
 * Whether a reader would say that `typed` is one of the accepted words: as it is, with a capital at the start,
 * all in capitals, with a full stop behind it, or as two of them with a hyphen. This is written from the
 * description of the dictionary and shares nothing with the checker.
 *
 * "either" is for the few spellings in which Hunspell has habits of its own. They all are about capitals, and are
 * described in packages/checker/README.md.
 */
export function shouldAccept({ accepted, project: { decisions, language: settings } }: Invented): (typed: string) => boolean | 'either' {
  const { casing, splitAtHyphen, tag } = settings;
  const clean = wordCleaner(settings, false);
  const fold = (word: string) => upperCase(lowerCase(word, casing), casing).normalize('NFC');
  const title = (word: string) => titleCase(word, casing).normalize('NFC');
  const upper = (word: string) => upperCase(word, casing).normalize('NFC');
  const capitals = new Set<string>();
  /** Accepted words without regard to capitals, if Hunspell treats their capitals in a way of its own. */
  const odd = new Set<string>();
  /** A word as it is, at the start of a sentence and in a headline. */
  const inCapitals = (word: string): string[] => {
    // և opens up in capitals; Greek capitals may go without their accents.
    const start = title(tag === 'hy' ? word.replace(/^և/, 'եվ') : word);
    const headline = upper(tag === 'hy' ? word.replaceAll('և', 'եվ') : word);
    // 'tis, 'Tis; ʻokina, ʻOkina.
    const mark = /^['ʻ]*/.exec(word)![0];
    return [
      word, start, headline,
      ...(mark === '' ? [] : [mark + title(word.slice(mark.length))]),
      ...(tag === 'el' ? [headline.normalize('NFD').replace(/[\u0300\u0301]/g, '').normalize('NFC')] : []),
    ];
  };
  for (const word of accepted) {
    for (const spelling of inCapitals(word)) capitals.add(spelling);
    const small = lowerCase(word, casing);
    if ((word !== small && word !== title(small)) || /[ßʉӏΐև]/u.test(small)) odd.add(fold(word));
  }
  // "foo-bar" can be refused although foo and bar are fine, and with it "Foo-bar" and "FOO-BAR".
  const refusals = [...decisions.values()].filter(({ verdict, word }) => verdict === 'no' && word.includes('-'));
  const refused = new Set(refusals.map(({ word }) => clean(word)).filter((word) => !accepted.has(word)).flatMap(inCapitals));
  const isKnown = (word: string): boolean => {
    if (word === '' || word === '-') return false;
    if (isNumber(word) || accepted.has(word) || capitals.has(word)) return true;
    if (!splitAtHyphen) return false;
    for (let at = word.indexOf('-'); at >= 0; at = word.indexOf('-', at + 1)) {
      const [start, end] = [word.slice(0, at), word.slice(at + 1)];
      if ((start === '' || isKnown(start)) && (end === '' || isKnown(end))) return true;
    }
    return false;
  };
  const isAwkward = (typed: string, word: string) =>
    // Hunspell cuts at the first or the second hyphen only, and not at one that begins the word.
    /-.*-.*-|^-.*-|--/.test(word) ||
    // It counts bytes to find the apostrophe in capitals, and gets lost among İ, ı and hyphens.
    (word.includes("'") && word.includes('-') && word === upper(word)) ||
    // It does not know that Σ is ς at the end of a word.
    (tag === 'el' && word.includes('-') && word === upper(word)) ||
    // Its search for ICONV entries can miss ϊ with separate dots when ΐ is there too.
    (tag === 'el' && /[ιΙ]\u0308/.test(typed));
  const isOdd = (word: string) => casing !== 'none' && word.split('-').some((_, i, parts) =>
    // Any stretch of parts, because the words themselves may have hyphens.
    parts.some((_, j) => j >= i && odd.has(fold(parts.slice(i, j + 1).join('-')))));

  return (typed) => {
    const word = clean(typed);
    const bare = word.replace(/\.+$/, '');
    if (accepted.has(typed)) return true;
    if (isAwkward(typed, bare)) return 'either';
    if (bare === '' || accepted.has(word) || accepted.has(bare) || capitals.has(bare)) return true;
    if (refused.has(bare)) return false;
    if (isOdd(bare) || [...refused].some((word) => fold(word) === fold(bare))) return 'either';
    if (splitAtHyphen && bare.includes('-') && casing !== 'none' && bare === upper(bare)) {
      // Of PARIS-LYON Hunspell makes Paris-lyon before it looks at the parts.
      const expected = isKnown(title(lowerCase(bare, casing)));
      return expected === isKnown(bare) ? expected : 'either';
    }
    return isKnown(bare);
  };
}

/** Words to ask about: the accepted and the refused ones, and everything close to them that is easy to get wrong. */
export function questions({ accepted, project: { language: settings, patterns, decisions }, word, random }: Invented): Set<string> {
  const { casing } = settings;
  const asked = new Set<string>([...decisions.keys(), ...accepted]);
  const words = [...accepted];
  const pick = () => words[Math.floor(random() * words.length)] ?? word();
  // Forms nobody confirmed: endings on words that do not take them, and two patterns at once.
  const ops = patterns.flatMap((pattern) => pattern.ops);
  const bases = [...words.slice(0, 40), ...patterns.flatMap((pattern) => pattern.members.map((member) => member.word))];
  for (const op of ops) {
    for (const base of bases) {
      const form = applyOp(base, op);
      if (form !== null) asked.add(form.normalize('NFC'));
    }
  }
  for (let i = 0; i < 40; i++) {
    const letters = [...pick()];
    const at = Math.floor(random() * letters.length);
    const other = [...word()];
    asked.add([...letters.slice(0, at), ...letters.slice(at + 1)].join(''));
    asked.add([...letters.slice(0, at), other[0], ...letters.slice(at)].join(''));
    asked.add([...letters.slice(0, at), other[0], ...letters.slice(at + 1)].join(''));
    asked.add(word());
    asked.add(pick() + pick());
    asked.add(`${pick()}-${pick()}`);
    asked.add(`${pick()}-${word()}`);
    asked.add(`${pick()}.`);
  }
  for (const text of [...asked].slice(0, 400)) {
    asked.add(titleCase(text, casing).normalize('NFC'));
    asked.add(upperCase(text, casing).normalize('NFC'));
    asked.add(lowerCase(text, casing).normalize('NFC'));
    // As it comes from programs that send accents apart, and with marks that are no part of the spelling.
    asked.add(text.normalize('NFD'));
    const mark = [...settings.ignoreChars][0];
    if (mark) asked.add([...text].join(mark));
    if (settings.apostrophe && text.includes(settings.apostrophe)) asked.add(text.replaceAll(settings.apostrophe, '’'));
  }
  for (const text of ['', '-', '--', '1', '1.5', '2-7', '12a', '1-', `-${pick()}`, `${pick()}-`]) asked.add(text);
  return asked;
}
