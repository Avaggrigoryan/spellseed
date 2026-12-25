import { scriptCounts } from '../text/scripts.ts';
import { compareWords, lowerCase } from '../util.ts';
import { conditionParts } from './affixing.ts';
import { blocksOf, firstGap } from './blocks.ts';
import { flagList, flagOf, usesTurkicCapitals, type AffixGroup, type AffixRule, type DictionaryEntry, type HunspellFile, type HunspellModel } from './format.ts';

export type LintCode =
  | 'no-encoding'
  | 'byte-order-mark'
  | 'not-decodable'
  | 'unreadable-line'
  | 'wrong-rule-count'
  | 'wrong-table-count'
  | 'interrupted-rules'
  | 'impossible-rule'
  | 'unused-rules'
  | 'undefined-flag'
  | 'flags-need-utf-8'
  | 'missing-word-count'
  | 'wrong-word-count'
  | 'duplicate-entry'
  | 'stray-space'
  | 'not-nfc'
  | 'mixed-scripts'
  | 'missing-from-try';

export interface LintIssue {
  /** error: Hunspell loses words over it. warning: very likely a mistake. note: worth knowing. */
  severity: 'error' | 'warning' | 'note';
  code: LintCode;
  file: 'aff' | 'dic';
  /** Counted from 1; null when it is about the file as a whole. */
  line: number | null;
  /** Plain English for the command line. */
  text: string;
  /** What the text names, for programs that say it in another language. */
  values: LintValues;
}

export interface LintValues {
  /** The rules or the table it is about: "SFX A", "REP". */
  name?: string;
  /** The number that a file announces; absent when it gives none. */
  declared?: number;
  /** The number that is really there. */
  found?: number;
  /** What stands in the line, shortened. */
  text?: string;
  flag?: string;
  /** Another line that has to do with it, counted from 1. */
  otherLine?: number;
  letters?: string;
  /** Codes of ISO 15924. */
  scripts?: string[];
  /** This stands for so many further issues of the same kind. */
  more?: number;
}

/** Of one kind, so that a file in the wrong encoding does not give a report as long as itself. */
const MOST_OF_A_KIND = 100;

const SEVERITY: Record<LintCode, LintIssue['severity']> = {
  'no-encoding': 'warning',
  'byte-order-mark': 'warning',
  'not-decodable': 'error',
  'unreadable-line': 'error',
  'wrong-rule-count': 'error',
  'wrong-table-count': 'error',
  'interrupted-rules': 'error',
  'impossible-rule': 'warning',
  'unused-rules': 'note',
  'undefined-flag': 'warning',
  'flags-need-utf-8': 'error',
  'missing-word-count': 'error',
  'wrong-word-count': 'warning',
  'duplicate-entry': 'warning',
  'stray-space': 'error',
  'not-nfc': 'warning',
  'mixed-scripts': 'warning',
  'missing-from-try': 'note',
};

class Report {
  readonly #issues: LintIssue[] = [];
  readonly #counts = new Map<string, number>();

  add(code: LintCode, file: 'aff' | 'dic', index: number | null, text: string, values: LintValues = {}, severity = SEVERITY[code]): void {
    const kind = `${file} ${code}`;
    const count = (this.#counts.get(kind) ?? 0) + 1;
    this.#counts.set(kind, count);
    if (count <= MOST_OF_A_KIND) this.#issues.push({ severity, code, file, line: index === null ? null : index + 1, text, values });
  }

  /** The gravest first, then in the order of the files. */
  finish(): LintIssue[] {
    for (const [kind, count] of this.#counts) {
      const [file, code] = kind.split(' ') as ['aff' | 'dic', LintCode];
      const more = count - MOST_OF_A_KIND;
      if (more > 0) this.#issues.push({ severity: SEVERITY[code], code, file, line: null, text: `${more} more of this kind.`, values: { more } });
    }
    const rank = ['error', 'warning', 'note'];
    const key = ({ severity, file, line }: LintIssue) => [rank.indexOf(severity), file === 'aff' ? 0 : 1, line ?? Infinity];
    return this.#issues.sort((a, b) => {
      const [x, y] = [key(a), key(b)];
      const at = x.findIndex((value, i) => value !== y[i]);
      return at < 0 ? compareWords(a.code, b.code) : x[at]! < y[at]! ? -1 : 1;
    });
  }
}

/** Looks for mistakes in a dictionary that people can put right. */
export function lintHunspell(model: HunspellModel): LintIssue[] {
  const report = new Report();
  if (!model.settings.has('SET')) {
    report.add('no-encoding', 'aff', null, 'There is no SET line, so Hunspell reads the files as ISO8859-1. Add "SET UTF-8" if they are in UTF-8.');
  }
  lintFile(report, 'aff', model.aff);
  lintFile(report, 'dic', model.dic);
  lintRules(report, model);
  lintFlags(report, model);
  lintWords(report, model);
  lintAlphabet(report, model);
  return report.finish();
}

function lintFile(report: Report, name: 'aff' | 'dic', { lines, hasByteOrderMark }: HunspellFile): void {
  if (hasByteOrderMark) {
    report.add('byte-order-mark', name, 0, 'The file begins with an invisible byte-order mark, which older programs take for a part of the first line.');
  }
  lines.forEach((text, line) => {
    if (text.includes('\ufffd')) report.add('not-decodable', name, line, `This line has characters that do not exist in the encoding of the file: ${quote(text)}.`, { text: short(text) });
  });
}

function lintRules(report: Report, model: HunspellModel): void {
  const { affixes, aff } = model;
  const unreadable = new Set(model.unreadable);
  for (const line of unreadable) {
    const text = aff.lines[line]!;
    report.add('unreadable-line', 'aff', line, `Hunspell cannot make sense of this line and ignores everything after it: ${quote(text)}.`, { text: short(text) });
  }
  for (const group of affixes) {
    for (const rule of group.rules) {
      if (canApply(group, rule)) continue;
      report.add('impossible-rule', 'aff', rule.line, `This rule takes away "${rule.strip}" but asks for "${rule.condition}" in the same place, so it can never apply.`, {
        text: short(aff.lines[rule.line]!),
      });
    }
  }
  for (const block of blocksOf(model)) {
    const { name, isTable, declared, line, rows } = block;
    const found = rows.length;
    // "BREAK 0" is a complete table.
    if (declared !== found) {
      const [code, unit] = isTable ? (['wrong-table-count', 'lines'] as const) : (['wrong-rule-count', 'rules'] as const);
      const values = { name, found, ...(declared !== null && { declared }) };
      report.add(code, 'aff', line, `${name} announces ${declared ?? 'no number of'} ${unit}, but ${found} follow.`, values);
    }
    const gap = firstGap(block);
    if (gap !== undefined && !unreadable.has(gap)) {
      report.add('interrupted-rules', 'aff', gap, `This line stands between the ${isTable ? 'lines' : 'rules'} of ${name}, which must follow each other without a gap.`, { name });
    }
  }
}

function canApply({ kind }: AffixGroup, { strip, condition }: AffixRule): boolean {
  const parts = conditionParts(condition);
  const letters = [...strip];
  if (kind === 'SFX') {
    parts.reverse();
    letters.reverse();
  }
  return parts.every((part, i) => letters[i] === undefined || new RegExp(`^${part}$`, 'u').test(letters[i]));
}

/** Directives whose value is a flag. */
const FLAG_DIRECTIVES = [
  'CIRCUMFIX', 'COMPOUNDBEGIN', 'COMPOUNDEND', 'COMPOUNDFLAG', 'COMPOUNDFORBIDFLAG', 'COMPOUNDLAST', 'COMPOUNDMIDDLE',
  'COMPOUNDPERMITFLAG', 'COMPOUNDROOT', 'FORBIDDENWORD', 'FORCEUCASE', 'KEEPCASE', 'LEMMA_PRESENT', 'NEEDAFFIX',
  'NONGRAMSUGGEST', 'NOSUGGEST', 'ONLYINCOMPOUND', 'PSEUDOROOT', 'SUBSTANDARD', 'WARN',
];

/** Flags that mean something: those of rules, of directives and of patterns for compound words. */
export function meaningfulFlags(model: HunspellModel): Set<string> {
  const known = new Set(model.affixes.map(({ flag }) => flag));
  for (const directive of FLAG_DIRECTIVES) {
    const flag = flagOf(model, directive);
    if (flag !== undefined) known.add(flag);
  }
  for (const { fields } of model.tables.get('COMPOUNDRULE')?.rows ?? []) {
    // Long and numeric flags stand in brackets there; * and ? say how often.
    for (const [one, inBrackets] of (fields[0] ?? '').matchAll(/\(([^)]*)\)|[^*?]/gu)) known.add(inBrackets ?? one);
  }
  for (const { fields } of model.tables.get('CHECKCOMPOUNDPATTERN')?.rows ?? []) {
    for (const field of fields) for (const flag of flagList(field.split('/')[1] ?? '', model.flagStyle)) known.add(flag);
  }
  return known;
}

function lintFlags(report: Report, model: HunspellModel): void {
  const known = meaningfulFlags(model);
  const uses = new Map<string, { file: 'aff' | 'dic'; line: number; text: string; count: number }>();
  const use = (flags: readonly string[], file: 'aff' | 'dic', line: number, text: string) => {
    for (const flag of flags) {
      const earlier = uses.get(flag);
      if (earlier) earlier.count++;
      else uses.set(flag, { file, line, text, count: 1 });
    }
  };
  for (const { word, flags, line } of model.entries) use(flags, 'dic', line, word);
  for (const { rules } of model.affixes) for (const { flags, add, line } of rules) use(flags, 'aff', line, add);

  // Happens to dictionaries that were converted from an older encoding.
  const strange = [...known, ...uses.keys()].find((flag) => flag > '\x7f');
  if (strange !== undefined && model.flagStyle === 'char' && /^utf-?8$/i.test(model.encoding)) {
    report.add('flags-need-utf-8', 'aff', null, `Flags like ${quote(strange)} need the line "FLAG UTF-8". Without it Hunspell mixes up the rules behind them.`, { flag: strange });
  }

  for (const [flag, { file, line, text, count }] of uses) {
    if (known.has(flag)) continue;
    report.add('undefined-flag', file, line, `The flag ${quote(flag)} of ${quote(text)} is not explained in the affix file. It is used ${times(count)}.`, { flag, text: short(text), found: count });
  }
  for (const { kind, flag, line } of model.affixes) {
    if (!uses.has(flag)) report.add('unused-rules', 'aff', line, `No word uses the rules ${kind} ${flag}.`, { name: `${kind} ${flag}` });
  }
}

/**
 * Entries with the same key say the same. The same word with other flags or notes is ordinary: a noun and a verb,
 * for example.
 */
export function entryKey({ word, flags, notes }: DictionaryEntry): string {
  return [word, flags.length > 1 ? [...flags].sort(compareWords) : flags, notes.trim()].join('\0');
}

/** Hunspell 1.7 refuses a list that announces more than this and ten times more than it has. */
const MOST_UNQUESTIONED = 8192;

function lintWords(report: Report, { declaredCount, dic, entries }: HunspellModel): void {
  if (!declaredCount && (entries.length > 0 || declaredCount === null)) {
    report.add('missing-word-count', 'dic', 0, 'The first line must be the number of words. Hunspell does not load the list without it.', { found: entries.length });
  } else if (declaredCount !== entries.length) {
    const [declared, found] = [declaredCount!, entries.length];
    const isAbsurd = declared > MOST_UNQUESTIONED && declared > 10 * found;
    report.add(
      'wrong-word-count', 'dic', 0,
      `The first line says ${declared} words, but there are ${found}.${isAbsurd ? ' With a number so far off, Hunspell may not load the list at all.' : ''}`,
      { declared, found }, isAbsurd ? 'error' : 'warning',
    );
  }
  const seen = new Map<string, number>();
  for (const entry of entries) {
    const { word, line } = entry;
    const text = dic.lines[line]!;
    const key = entryKey(entry);
    const first = seen.get(key);
    if (first === undefined) seen.set(key, line);
    else report.add('duplicate-entry', 'dic', line, `${quote(text)} is already in line ${first + 1}.`, { text: short(text), otherLine: first + 1 });

    if (/^[ \t]|[ \t]$/.test(word)) report.add('stray-space', 'dic', line, `There is a space before or after ${quote(word.trim())}, so it never matches.`, { text: short(word.trim()) });
    if (word !== word.normalize('NFC')) report.add('not-nfc', 'dic', line, `${quote(word)} is written with separate accents. Most programs send the joined letters.`, { text: short(word) });
    const scripts = /^[\0-\x7f]*$/.test(word) ? [] : [...scriptCounts(word).keys()].sort(compareWords);
    if (scripts.length > 1) {
      report.add('mixed-scripts', 'dic', line, `${quote(word)} mixes letters of ${scripts.join(' and ')}. Some letters look alike in both.`, { text: short(word), scripts });
    }
  }
}

/** Letters in fewer words than one in a thousand are most likely from foreign names. */
const RARE = 0.001;

/** Letters of the words that TRY does not have, the most frequent first. Hunspell never tries them in suggestions. */
export function lettersMissingFromTry(model: HunspellModel): string[] {
  const { entries, settings } = model;
  const casing = usesTurkicCapitals(model) ? 'turkic' : 'default';
  const counts = new Map<string, number>();
  const noSuggestions = [flagOf(model, 'SUBSTANDARD'), flagOf(model, 'FORBIDDENWORD')];
  for (const { word, flags } of entries) {
    if (flags.some((flag) => noSuggestions.includes(flag))) continue;
    for (const letter of new Set(lowerCase(word, casing))) if (/[\p{L}\p{M}]/u.test(letter)) counts.set(letter, (counts.get(letter) ?? 0) + 1);
  }
  const known = new Set(lowerCase(settings.get('TRY') ?? '', casing));
  return [...counts]
    .filter(([letter, count]) => !known.has(letter) && count >= entries.length * RARE)
    .sort(([a, m], [b, n]) => n - m || compareWords(a, b))
    .map(([letter]) => letter);
}

function lintAlphabet(report: Report, model: HunspellModel): void {
  const missing = lettersMissingFromTry(model);
  if (missing.length === 0) return;
  const line = model.aff.lines.findIndex((text) => /^TRY[ \t]/.test(text));
  const letters = missing.slice(0, 60).join('') + (missing.length > 60 ? '…' : '');
  const what = line < 0 ? 'There is no TRY line' : 'TRY lacks letters';
  report.add('missing-from-try', 'aff', line < 0 ? null : line, `${what}, so mistakes with these letters get fewer suggestions: ${letters}`, { letters });
}

function short(text: string): string {
  const all = [...text];
  return all.slice(0, 60).join('') + (all.length > 60 ? '…' : '');
}

function quote(text: string): string {
  return `"${short(text)}"`;
}

function times(count: number): string {
  return count === 1 ? 'once' : `${count} times`;
}
