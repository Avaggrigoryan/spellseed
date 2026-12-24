import type { ReportCard } from '../types.ts';
import { ProjectError } from './errors.ts';
import { Fields, inOrder, isObject, parseJson, writeJson } from './json.ts';

const REPORT_KEYS = [
  'format', 'version', 'language', 'grade', 'textWords', 'distinctWords', 'heldOut', 'folds',
  'running', 'distinct', 'falseAlarmsPerPage', 'typosCaught', 'curve', 'forecastDouble', 'dictionary',
] as const;

/** A report card as the text of a JSON file, always in the same key order. */
export function reportToJson(report: ReportCard): string {
  return writeJson({
    ...inOrder(report, REPORT_KEYS),
    running: inOrder(report.running, ['value', 'low', 'high']),
    distinct: inOrder(report.distinct, ['value', 'low', 'high']),
    curve: report.curve.map((point) => inOrder(point, ['words', 'running'])),
    dictionary: inOrder(report.dictionary, ['entries', 'accepts', 'patterns']),
  });
}

export function reportFromJson(text: string, path: string): ReportCard {
  const raw = parseJson(text, path);
  const f = new Fields(raw, path);
  if (raw['format'] !== 'spellseed-report') throw new ProjectError('bad-value', 'this is not a report card.', path);
  const version = f.text('version');
  if (!/^1\.\d+$/.test(version)) {
    throw new ProjectError('newer-version', `report cards of version ${version} are not understood here.`, path);
  }

  const amount = (from: Fields, key: string): number => {
    const value = from.number(key, Number.NaN);
    return value >= 0 && Number.isFinite(value) ? value : from.fail(key, 'a number that is not negative');
  };
  const share = (from: Fields, key: string): number => {
    const value = amount(from, key);
    return value <= 1 ? value : from.fail(key, 'between 0 and 1');
  };
  const range = (key: string): ReportCard['running'] => {
    const at = f.object(key);
    return { ...at.unknown(['value', 'low', 'high']), value: share(at, 'value'), low: share(at, 'low'), high: share(at, 'high') };
  };
  const dictionary = f.object('dictionary');

  return {
    ...f.unknown(REPORT_KEYS),
    format: 'spellseed-report',
    version: version as ReportCard['version'],
    language: f.text('language'),
    grade: f.oneOf('grade', ['not-enough-text', 'draft', 'usable', 'strong']),
    textWords: amount(f, 'textWords'),
    distinctWords: amount(f, 'distinctWords'),
    heldOut: f.oneOf('heldOut', ['sources', 'passages']),
    folds: amount(f, 'folds'),
    running: range('running'),
    distinct: range('distinct'),
    falseAlarmsPerPage: amount(f, 'falseAlarmsPerPage'),
    typosCaught: share(f, 'typosCaught'),
    curve: f.objects('curve').map((point) => ({ words: amount(point, 'words'), running: share(point, 'running') })),
    forecastDouble: raw['forecastDouble'] === null || raw['forecastDouble'] === undefined ? null : share(f, 'forecastDouble'),
    dictionary: {
      ...dictionary.unknown(['entries', 'accepts', 'patterns']),
      entries: amount(dictionary, 'entries'),
      accepts: amount(dictionary, 'accepts'),
      patterns: amount(dictionary, 'patterns'),
    },
  };
}

/** True when what was measured does not allow calling the dictionary usable yet. */
export function isDraft(report: ReportCard | null | undefined): boolean {
  return !isObject(report) || (report.grade !== 'usable' && report.grade !== 'strong');
}
