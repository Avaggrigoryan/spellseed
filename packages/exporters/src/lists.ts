import { buildLexicon, expandDictionary, isDraft, reportToJson, wordKey } from '@spellseed/core';
import { dictionaryTitle, DRAFT_NOTICE, fileName, languageName, reportToShare } from './common.ts';
import { licenceOf } from './licences.ts';
import { oneLine } from './text.ts';
import type { PackageFile, PackageInput } from './types.ts';

const encode = (text: string): Uint8Array => new TextEncoder().encode(text);

/** Dictionaries that accept more words than this are of no use written out one by one. */
export const MAX_LISTED = 2_000_000;

export function canBeListed({ compiled }: PackageInput): boolean {
  return compiled.stats.accepts <= MAX_LISTED;
}

/**
 * Every word the dictionary accepts. Dictionaries from elsewhere may hold anything, so entries with
 * breaks inside, or that a spreadsheet would take for a formula, are not written into a list.
 */
function words({ compiled }: PackageInput): string[] {
  return expandDictionary(compiled.aff, compiled.dic, MAX_LISTED).filter((word) => !/^[=+@#"]|[\p{Cc}\u2028\u2029]/u.test(word));
}

/** One word per line and nothing else, so that any program can read it. */
export function toWordList(input: PackageInput): PackageFile {
  return {
    name: fileName(input, '.txt', 'words'),
    mime: 'text/plain;charset=utf-8',
    bytes: encode(words(input).map((word) => `${word}\n`).join('')),
  };
}

/**
 * The word list for a predictive text model in Keyman Developer: word, tab, how often it was seen.
 * Keyman reads a missing number as "once", which is right for forms that only an ending produced.
 */
export function toKeymanTsv(input: PackageInput): PackageFile {
  const { project, report, date } = input;
  const { entries, byKey } = input.lexicon ?? buildLexicon(project);
  const seen = (word: string): number => {
    const entry = entries[byKey.get(wordKey(word, project.language.casing)) ?? -1];
    // "polish" and "Polish" share a key; the number belongs to the usual spelling only.
    return entry?.word === word ? entry.count : 0;
  };
  const about = [
    `${dictionaryTitle(project)} ${oneLine(project.info.version)}, ${oneLine(date)}`,
    `Language: ${languageName(project)}, ${project.language.tag}`,
    ...(isDraft(report) ? [DRAFT_NOTICE] : []),
    `Licence: ${licenceOf(project.info.licence).name || 'none chosen yet'}`,
    'Add this file to a lexical model project in Keyman Developer.',
  ];
  const lines = words(input)
    // Words such as "-lar" are an ending on their own. A spreadsheet would read them as a formula.
    .filter((word) => !word.startsWith('-'))
    .map((word) => `${word}\t${seen(word) || ''}`);
  return {
    name: fileName(input, '.tsv', 'keyman'),
    mime: 'text/tab-separated-values;charset=utf-8',
    bytes: encode([...about.map((line) => `# ${line}`), ...lines, ''].join('\n')),
  };
}

export function toReportJson(input: PackageInput): PackageFile {
  const report = reportToShare(input.report);
  if (report === null) throw new Error('There is no report card, because this dictionary has not been measured on enough text.');
  return { name: fileName(input, '.json', 'report'), mime: 'application/json', bytes: encode(reportToJson(report)) };
}
