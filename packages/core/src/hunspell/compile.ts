import { createChecker } from '@spellseed/checker';
import { irregularForms } from '../patterns/ops.ts';
import { passingSpellings, refusedBy } from '../review/spelling.ts';
import { includedWords } from '../review/states.ts';
import { smallLetters } from '../text/lexicon.ts';
import { SMALL_PALOCHKA } from '../text/scripts.ts';
import { wordCleaner } from '../text/words.ts';
import type { CompiledDictionary, EdgeEdit, LanguageSettings, Lexicon, Pattern, Project, WordState } from '../types.ts';
import { compareWords, lowerCase, titleCase, upperCase } from '../util.ts';
import { affixRules, confirmedForms, ruleForms, sameWords } from './affixes.ts';
import { breakingSigns, countLetters, inputConversions, palochkaConversions, relatedLetters, tryCharacters, wordCharacters, type LetterCounts } from './alphabet.ts';
import { capitalHelper } from './capitals.ts';
import { DictionaryError } from './errors.ts';
import { CAPITALS, FORBIDDEN, LAST_PATTERN_FLAG, NO_SUGGEST } from './flags.ts';

const MOST_FORMS = 5_000_000;
/** Hunspell does not look at anything longer. In bytes of UTF-8. */
const LONGEST_WORD = 299;

/**
 * Writes the project as a Hunspell dictionary that accepts exactly the included words, the confirmed members of
 * patterns with their forms, and the irregular forms the user typed in, but nothing that was refused. On top of that
 * come only the capitals, numbers and hyphenated words that Hunspell allows everywhere.
 */
export function compileDictionary(project: Project, lexicon: Lexicon, states: readonly WordState[]): CompiledDictionary {
  // Opening a saved project puts its patterns in the order of their ids, and must not change the dictionary.
  const patterns = project.patterns.filter((pattern) => pattern.enabled).sort((a, b) => compareWords(a.id, b.id));
  refuseTooMuch(patterns, lexicon);
  const included = includedWords(project, lexicon, states);
  // A refusal counts for the word in every spelling, and the text may show it in another one by now.
  const refused = [...project.decisions.values()].filter(({ verdict }) => verdict === 'no').map(({ word }) => word);
  for (const { id, word } of lexicon.entries) if (states[id] === 'no') refused.push(word);
  const writer = new DictionaryWriter(project, included, refused);
  for (const { word, noSuggest } of included) writer.addWord(word, noSuggest);
  for (const pattern of patterns) writer.addPattern(pattern);
  return writer.finish();
}

function refuseTooMuch(patterns: readonly Pattern[], lexicon: Lexicon): void {
  if (patterns.length > LAST_PATTERN_FLAG) throw tooManyPatterns();
  let forms = lexicon.entries.length;
  for (const { ops, members } of patterns) forms += (ops.length + 1) * members.filter((m) => m.verdict === 'yes').length;
  if (forms > MOST_FORMS) {
    throw new DictionaryError('too-many-forms', `This project makes about ${forms} word forms. The limit is ${MOST_FORMS}. Switch off some patterns.`);
  }
}

const tooManyPatterns = () =>
  new DictionaryError('too-many-patterns', `A dictionary can hold ${LAST_PATTERN_FLAG} patterns at most. Switch off some patterns.`);

interface AffixClass {
  kind: 'PFX' | 'SFX';
  flag: number;
  cross: boolean;
  rules: EdgeEdit[];
}

/** Why a word cannot be stored, worded for the warning. */
const REFUSALS = {
  characters: 'Left out because of a space, a backslash or a control character in it',
  length: 'Left out because Hunspell does not check words this long',
  script: 'Left out because Hunspell loses such letters in a language that has marks to skip',
};

class DictionaryWriter {
  readonly #project: Project;
  readonly #clean: (word: string) => string;
  readonly #isRefused: (word: string) => boolean;
  /** Lines of the word list: the word and its pattern flags. */
  readonly #lines = new Map<string, number[]>();
  /** Every accepted word, and whether it must never be suggested. */
  readonly #accepted = new Map<string, boolean>();
  readonly #classes: AffixClass[] = [];
  /** Words that already carry the flags of a pattern whose prefixes and suffixes combine. */
  readonly #crossed = new Set<string>();
  readonly #refused = new Map<keyof typeof REFUSALS, Set<string>>();
  /** What the user said no to. */
  readonly #unwanted: readonly string[];
  readonly #ignore: string;
  /** Signs at which Hunspell takes a word apart, to look up the pieces. */
  readonly #breaks: readonly string[];
  #patterns = 0;

  constructor(project: Project, included: readonly { word: string }[], unwanted: readonly string[]) {
    this.#project = project;
    this.#unwanted = unwanted;
    this.#clean = wordCleaner(project.language, false);
    this.#isRefused = refusedBy(project);
    this.#ignore = ignorableMarks(project.language, included);
    this.#breaks = breakingSigns(project.language, this.#clean);
  }

  addWord(text: string, noSuggest: boolean): void {
    const word = this.#clean(text);
    if (this.#accept(word, noSuggest)) this.#list(word);
  }

  addPattern(pattern: Pattern): void {
    const { decisions } = this.#project;
    const isQuiet = (word: string) => decisions.get(word)?.noSuggest === true;
    for (const form of irregularForms(pattern)) if (!this.#isRefused(this.#clean(form))) this.addWord(form, isQuiet(form));

    const members = pattern.members.filter((member) => member.verdict === 'yes');
    if (members.length > 0) this.#patterns++;
    const rules = affixRules(pattern.ops, this.#clean);
    let flags: number[] | undefined;
    for (const member of members) {
      const word = this.#clean(member.word);
      const quiet = isQuiet(member.word);
      // A "no" to a word says nothing about its forms.
      const isIn = !this.#isRefused(word);
      if (isIn) {
        if (!this.#accept(word, quiet)) continue;
        this.#list(word);
      }

      const forms = confirmedForms(member.word, member.except, pattern.ops, this.#clean)
        .map((form) => (form === null || this.#isRefused(form) ? null : form));
      const byRule = new Set([word]);
      forms.forEach((form, op) => {
        if (form !== null && this.#accept(form, quiet || isQuiet(form)) && rules.covers[op]) byRule.add(form);
      });
      const hasQuietForm = !quiet && forms.some((form) => form !== null && isQuiet(form));
      // Listing the forms is always right. Rules save space where they make exactly the same forms, which they do not
      // for a word with exceptions or when letters merge with their neighbours; where a second pattern has prefixes
      // that would combine with the suffixes of this one; and for "NATO", whose rules Hunspell also applies to "Nato".
      const flagged =
        isIn &&
        byRule.size > 1 &&
        !hasQuietForm &&
        this.#hasPlainCapitals(word) &&
        !(rules.cross && this.#crossed.has(word)) &&
        sameWords(ruleForms(word, rules), byRule);
      if (flagged) {
        flags ??= this.#addClasses(rules.prefixes, rules.suffixes, rules.cross);
        this.#list(word, flags);
        if (rules.cross) this.#crossed.add(word);
      }
      forms.forEach((form, op) => {
        if (form !== null && this.#accepted.has(form) && !(flagged && rules.covers[op])) this.#list(form);
      });
    }
  }

  finish(): CompiledDictionary {
    const accepts = this.#accepted.size;
    const warnings = this.#warnings();
    const aff = this.#affixFile();
    const { casing } = this.#project.language;
    const capitalsOf = capitalHelper(this.#project.language);
    const forms = this.#capitalForms(capitalsOf);
    const refused = this.#refusedInPieces();
    if (forms.size > 0 || refused.length > 0) {
      // Hunspell judges the lines so far; what it gets wrong for readers is then said outright.
      const hunspell = createChecker(aff, this.#wordFile());
      const forbidden = new Set<string>();
      for (const word of refused) {
        // "ev-göl" does not pass where only the name "Ev" is known, but EV-GÖL does. One line forbids both.
        const capitals = upperCase(word, casing);
        if (![word, titleCase(word, casing), capitals].some((spelling) => hunspell.check(spelling))) continue;
        this.#list(word, [FORBIDDEN]);
        forbidden.add(capitals);
      }
      for (const [form, quiet] of forms) {
        const capitals = upperCase(form, casing);
        // Nobody wants İSTANBUL for a slip in "istanbul"; Hunspell writes suggestions in capitals by itself.
        const isQuiet = quiet || form === capitals;
        if (!hunspell.check(form) || forbidden.has(capitals)) this.#list(form, isQuiet ? [NO_SUGGEST, CAPITALS] : [CAPITALS]);
      }
    }
    // By now both halves of ǂGao-ǂgao have a line, and Hunspell does not see that this is ǂgao-ǂgao with a capital.
    const isWanted = (form: string) => forms.has(form) || passingSpellings(form, casing).some((spelling) => this.#accepted.has(spelling));
    const unseen = refused.flatMap((word) => [word, ...capitalsOf(word)]).filter((form) => !isWanted(form));
    if (unseen.length > 0) {
      const hunspell = createChecker(aff, this.#wordFile());
      for (const form of unseen) if (hunspell.check(form)) this.#list(form, [FORBIDDEN]);
    }
    return { aff, dic: this.#wordFile(), stats: { entries: this.#lines.size, accepts, patterns: this.#patterns }, warnings };
  }

  /** True for "paris" and "Paris", false for "PARIS" and "pArIs". */
  #hasPlainCapitals(word: string): boolean {
    const { casing } = this.#project.language;
    const small = lowerCase(word, casing);
    return word === small || word === titleCase(small, casing);
  }

  /** False when the word cannot be in a dictionary. */
  #accept(word: string, quiet: boolean): boolean {
    const refusal = this.#refusal(word);
    if (refusal !== undefined) {
      const words = this.#refused.get(refusal);
      if (words) words.add(word);
      else this.#refused.set(refusal, new Set([word]));
      return false;
    }
    // Numbers are accepted without being listed.
    if (word === '' || /^[0-9]+([.,-][0-9]+)*$/.test(word)) return false;
    this.#accepted.set(word, quiet && this.#accepted.get(word) !== false);
    return true;
  }

  #refusal(word: string): keyof typeof REFUSALS | undefined {
    if (/[\s\\\p{Cc}\p{Cs}]/u.test(word)) return 'characters';
    if (word.length * 3 > LONGEST_WORD && new TextEncoder().encode(word).length > LONGEST_WORD) return 'length';
    if (this.#ignore && isBeyondHunspell(word)) return 'script';
    return undefined;
  }

  #list(word: string, flags: readonly number[] = []): void {
    const known = this.#lines.get(word);
    if (!known) this.#lines.set(word, [...flags]);
    else for (const flag of flags) if (!known.includes(flag)) known.push(flag);
  }

  #addClasses(prefixes: EdgeEdit[], suffixes: EdgeEdit[], cross: boolean): number[] {
    const added: AffixClass[] = [];
    for (const [kind, rules] of [['PFX', prefixes], ['SFX', suffixes]] as const) {
      if (rules.length > 0) added.push({ kind, flag: this.#classes.length + added.length + 1, cross, rules });
    }
    this.#classes.push(...added);
    if (this.#classes.length > LAST_PATTERN_FLAG) throw tooManyPatterns();
    return added.map(({ flag }) => flag);
  }

  /** Spellings with capitals that Hunspell may not find by itself, and whether they must never be suggested. */
  #capitalForms(capitalsOf: (word: string) => string[]): Map<string, boolean> {
    const found = new Map<string, boolean>();
    for (const [word, quiet] of this.#accepted) {
      for (const form of capitalsOf(word)) if (!this.#accepted.has(form)) found.set(form, quiet);
    }
    return found;
  }

  /** Words like "foo-bar" that the user refused, and that Hunspell may accept because foo and bar are fine. */
  #refusedInPieces(): string[] {
    const { casing } = this.#project.language;
    const words = this.#unwanted.filter((word) => this.#breaks.some((sign) => word.includes(sign)))
      .flatMap((word) => [word, smallLetters(word, casing)]);
    return [...new Set(words.map((word) => this.#clean(word)))]
      .filter((word) => !this.#accepted.has(word) && this.#refusal(word) === undefined);
  }

  #wordFile(): string {
    const lines = [...this.#lines].sort(([a], [b]) => compareWords(a, b)).map(([word, flags]) => {
      const all = this.#accepted.get(word) ? [...flags, NO_SUGGEST] : flags;
      return word.replaceAll('/', '\\/') + (all.length > 0 ? `/${all.join(',')}` : '');
    });
    return [lines.length, ...lines, ''].join('\n');
  }

  #affixFile(): string {
    const { language, info } = this.#project;
    const { casing } = language;
    const counts = this.#letterCounts();
    const conversions = inputConversions(counts, language, this.#clean, palochkaConversions(this.#accepted.keys(), language));
    const table = (name: string, rows: readonly string[]) =>
      rows.length > 0 ? [`${name} ${rows.length}`, ...rows.map((row) => `${name} ${row}`)] : [];

    const lines = [
      'SET UTF-8',
      ...[`${info.title} ${info.version}`, `Licence: ${info.licence}`, 'Made with Spellseed']
        .map((text) => `# ${text.replace(/[\s\p{Cc}]+/gu, ' ').trim()}`),
      ...(casing === 'turkic' ? [`LANG ${turkicLanguage(language.tag)}`] : []),
      'FLAG num',
      ...line('TRY', tryCharacters(counts)),
      ...line('WORDCHARS', wordCharacters(counts, language, conversions)),
      ...line('IGNORE', this.#ignore),
      ...table('ICONV', conversions.map((pair) => pair.join(' '))),
      // Only hyphens are also handed over at the edge of a word.
      ...(this.#breaks.length === 0 ? ['BREAK 0'] : table('BREAK', this.#breaks.flatMap((sign) => (sign === '-' ? ['-', '^-', '-$'] : [sign])))),
      `NOSUGGEST ${NO_SUGGEST}`,
      `FORBIDDENWORD ${FORBIDDEN}`,
      `SUBSTANDARD ${CAPITALS}`,
      // Hunspell's own defaults bring up words that share only a few letters.
      'MAXNGRAMSUGS 3',
      'MAXDIFF 4',
      ...table('MAP', relatedLetters(counts)),
      ...table('REP', this.#corrections()),
    ];
    for (const { kind, flag, cross, rules } of this.#classes) {
      lines.push(`${kind} ${flag} ${cross ? 'Y' : 'N'} ${rules.length}`);
      for (const { strip, add } of rules) lines.push(`${kind} ${flag} ${strip || '0'} ${add || '0'} ${condition(strip)}`);
    }
    return lines.join('\n') + '\n';
  }

  /** From the word list and the endings, in small letters; going through all forms would take long and change little. */
  #letterCounts(): LetterCounts {
    const counts: LetterCounts = new Map();
    // Unicode has a small palochka, but where that is a letter the words are all written with the other one.
    const palochka = this.#clean(SMALL_PALOCHKA);
    const small = (text: string) => lowerCase(text, this.#project.language.casing).replaceAll(SMALL_PALOCHKA, palochka);
    const uses = new Map<number, number>();
    for (const [word, flags] of this.#lines) {
      countLetters(counts, small(word));
      for (const flag of flags) uses.set(flag, (uses.get(flag) ?? 0) + 1);
    }
    for (const { flag, rules } of this.#classes) {
      for (const { add } of rules) countLetters(counts, small(add), uses.get(flag));
    }
    return counts;
  }

  /** REP lines for the corrections the user gave, each for exactly that word. */
  #corrections(): string[] {
    const rows: string[] = [];
    for (const { word, verdict, fix } of this.#project.decisions.values()) {
      if (verdict !== 'no' || !fix) continue;
      const wrong = this.#clean(word);
      const right = fix.split(/\s+/).map(this.#clean).filter(Boolean);
      if (this.#accepted.has(wrong) || /[\s_^$]/.test(wrong) || right.some((part) => part.includes('_'))) continue;
      // Hunspell would not offer a word that it does not accept itself.
      if (right.length > 0 && right.every((part) => this.#accepted.has(part))) rows.push(`^${wrong}$ ${right.join('_')}`);
    }
    return rows.sort(compareWords);
  }

  #warnings(): string[] {
    const lost = [...this.#project.language.ignoreChars].filter((char) => !this.#ignore.includes(char));
    return [
      ...[...this.#refused].map(([reason, words]) => warning(REFUSALS[reason], words)),
      ...(lost.length > 0 ? [warning('Hunspell cannot skip these marks in this language, so words typed with them get underlined', lost)] : []),
    ];
  }
}

/** The sentence, the number of cases and the first few of them. */
function warning(sentence: string, cases: Iterable<string>): string {
  const all = [...cases].sort(compareWords);
  const shown = all.slice(0, 5).map((word) => `"${[...word].slice(0, 40).join('')}"`);
  return `${sentence} (${all.length}): ${shown.join(', ')}${all.length > shown.length ? ', …' : ''}`;
}

function line(name: string, value: string): string[] {
  return value === '' ? [] : [`${name} ${value}`];
}

/** Spells out the letters to be taken off. The few characters with a meaning of their own there become "any". */
function condition(strip: string): string {
  return strip === '' ? '.' : strip.replace(/[[\]^.]/g, '.');
}

/** Hunspell works with 16 bits per character where it looks into words: for IGNORE and for capitals. */
function isBeyondHunspell(text: string): boolean {
  return /[\u{10000}-\u{10ffff}]/u.test(text);
}

/**
 * The marks Hunspell can be told to skip. Not letters with capitals, which it would skip in only one form. And none
 * at all for a language written beyond U+FFFF: Hunspell then loses the words themselves.
 */
function ignorableMarks({ ignoreChars }: LanguageSettings, words: readonly { word: string }[]): string {
  if (words.filter(({ word }) => isBeyondHunspell(word)).length * 2 > words.length) return '';
  return [...new Set(ignoreChars)]
    .filter((char) => !isBeyondHunspell(char) && !/[\s\\\p{Cc}\p{Changes_When_Casemapped}]/u.test(char))
    .join('');
}

/** Hunspell turns on the dotted and the dotless i for these names only; Tatar, Kazakh and Gagauz pass as Turkish. */
function turkicLanguage(tag: string): string {
  const [language = ''] = tag.toLowerCase().split('-');
  return { az: 'az_AZ', crh: 'crh' }[language] ?? 'tr_TR';
}
