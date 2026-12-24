import type { CleanSettings, Grade, LanguageSettings } from '../types.ts';
import { compareWords } from '../util.ts';
import { normalizeText, tokenize, wordKey } from '../text/index.ts';
import { gradeOf } from './grade.ts';
import { falseAlarms, share } from './numbers.ts';
import { typosCaught } from './typos.ts';

/** The figures of a report card for a finished checker on text it was not made from. */
export interface AuditReport {
  language: string;
  grade: Grade;
  textWords: number;
  distinctWords: number;
  /** Low and high are the worst and best of five equal stretches of the text. */
  running: { value: number; low: number; high: number };
  distinct: { value: number; low: number; high: number };
  falseAlarmsPerPage: number;
  typosCaught: number;
  /** The words it underlines, most frequent first. */
  unknown: { word: string; count: number }[];
}

const STRETCHES = 5;

/** The text is judged as it stands: only what every text goes through, no repairs. */
const AS_IT_STANDS: CleanSettings = { dedupeLines: false, fixMixedScripts: false, replacements: [], excludedLines: [] };

interface AuditedWord {
  word: string;
  key: string;
  count: number;
  accepted: boolean;
}

/**
 * Tries any checker on fresh text. Every word it underlines counts as a false alarm, so mistakes in
 * the text itself make the checker look a little worse than it is, never better.
 * Null when the text has no words.
 */
export function auditText(check: (word: string) => boolean, text: string, language: LanguageSettings, options: { seed?: number } = {}): AuditReport | null {
  const words = new Map<string, AuditedWord>();
  const tokens: AuditedWord[] = [];
  for (const { word } of tokenize(normalizeText(text, language, AS_IT_STANDS), language)) {
    let found = words.get(word);
    if (!found) {
      found = { word, key: wordKey(word, language.casing), count: 0, accepted: check(word) };
      words.set(word, found);
    }
    found.count++;
    tokens.push(found);
  }
  if (tokens.length === 0) return null;

  const parts: ReturnType<typeof tally>[] = [];
  const stretches = Math.min(STRETCHES, tokens.length);
  for (let i = 0; i < stretches; i++) {
    parts.push(tally(tokens.slice(Math.floor((i * tokens.length) / stretches), Math.floor(((i + 1) * tokens.length) / stretches))));
  }
  const whole = tally(tokens);
  const range = (of: 'running' | 'distinct') => ({
    value: share(whole[of]),
    low: share(Math.min(...parts.map((p) => p[of]))),
    high: share(Math.max(...parts.map((p) => p[of]))),
  });
  const all = [...words.values()];
  const report: Omit<AuditReport, 'grade'> = {
    language: language.tag,
    textWords: tokens.length,
    distinctWords: whole.distinctWords,
    running: range('running'),
    distinct: range('distinct'),
    falseAlarmsPerPage: falseAlarms(share(whole.running)),
    typosCaught: share(typosCaught(all.filter((w) => w.accepted), all, check, language.casing, options.seed ?? 1)),
    unknown: all
      .filter((w) => !w.accepted)
      .sort((a, b) => b.count - a.count || compareWords(a.word, b.word))
      .map(({ word, count }) => ({ word, count })),
  };
  return { ...report, grade: gradeOf(report) };
}

/** Different words are counted without regard to capitals; one is known if it is accepted at least as often as not. */
function tally(tokens: readonly AuditedWord[]): { running: number; distinct: number; distinctWords: number } {
  let accepted = 0;
  const balance = new Map<string, number>();
  for (const { key, accepted: ok } of tokens) {
    if (ok) accepted++;
    balance.set(key, (balance.get(key) ?? 0) + (ok ? 1 : -1));
  }
  const known = [...balance.values()].filter((b) => b >= 0).length;
  return { running: accepted / tokens.length, distinct: known / balance.size, distinctWords: balance.size };
}
