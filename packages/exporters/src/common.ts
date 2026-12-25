import { inHundred, isDraft, leadingScript, reportToJson, scriptCounts, type Project, type ReportCard } from '@spellseed/core';
import { licenceOf, licenceText } from './licences.ts';
import { oneLine, plainLines } from './text.ts';
import type { PackageInput } from './types.ts';

/** What every package has in common: names, version numbers and the plain-language papers inside. */

export function escapeXml(text: string): string {
  return text
    // XML 1.0 has no way at all to write most control characters or half a surrogate pair.
    .replace(/[^\t\n\r\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu, '')
    .replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

/** The language for people who may not know its own name: "Cymraeg (Welsh)". */
export function languageName({ language }: Project): string {
  const [own, english] = [oneLine(language.name), oneLine(language.englishName ?? '')];
  return english === '' || english === own ? own : `${own} (${english})`;
}

/** The title, or something descriptive when it is missing or only repeats the language. */
export function dictionaryTitle({ language, info }: Project): string {
  const title = oneLine(info.title);
  return title === '' || title === language.name ? `${oneLine(language.englishName ?? language.name)} spelling dictionary` : title;
}

/** One to four numbers with dots, the only form that both LibreOffice and Firefox accept. */
export function numericVersion(version: string): string {
  const numbers = /\d{1,9}(?:\.\d{1,9}){0,3}/.exec(version)?.[0] ?? '0.1';
  return numbers.split('.').map(Number).join('.');
}

/** The language tag with nothing in it that could surprise a file system. */
export function safeTag(project: Project): string {
  return project.language.tag.replace(/[^A-Za-z0-9-]/g, '').slice(0, 60) || 'und';
}

/** Windows keeps these names for devices, whatever comes after a dot: "con", "aux.txt". */
export function isDeviceName(name: string): boolean {
  return /^(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$)/i.test(name);
}

/** What the .aff and .dic files are called. "con" (Cofán) and "aux" (Aurá) are language codes too. */
export function dictionaryName(project: Project): string {
  const tag = safeTag(project);
  return isDeviceName(tag) ? `${tag}-dictionary` : tag;
}

/** "lad-spelling-1.0.0-draft.oxt" */
export function fileName({ project, report }: PackageInput, extension: string, kind = 'spelling'): string {
  return `${safeTag(project)}-${kind}-${numericVersion(project.info.version)}${isDraft(report) ? '-draft' : ''}${extension}`;
}

/** ISO 15924 code of the script most words of the dictionary are written in. */
export function scriptOfDictionary(dic: string): string {
  const counts = new Map<string, number>();
  // A few thousand entries are plenty, and flags after the slash are digits.
  for (const line of dic.split('\n', 5000).slice(1)) {
    for (const [script, count] of scriptCounts(line)) counts.set(script, (counts.get(script) ?? 0) + count);
  }
  return leadingScript(counts) ?? 'Latn';
}

const ofHundred = (share: number): string => `${inHundred(share)} of 100`;

export const DRAFT_NOTICE = 'DRAFT. This dictionary is not finished. It will underline many words that are written correctly.';

export const NOT_WRONG = 'An underlined word is not a wrong word. It is a word that is not in the list yet.';

/** The report card when it can be handed on. With too little text it holds figures, but any of them would be a guess. */
export function reportToShare(report: ReportCard | null): ReportCard | null {
  return report?.grade === 'not-enough-text' ? null : report;
}

/** The report card in sentences. */
export function reportInWords(report: ReportCard | null): string[] {
  if (report === null) return ['It has not been measured how well this dictionary works, because there was no text to measure it with.'];
  if (report.grade === 'not-enough-text') {
    return [`There was not enough text to measure how well this dictionary works (${report.textWords} words; at least 5000 are needed).`];
  }
  const alarms = Math.round(report.falseAlarmsPerPage);
  return [
    `In text it has never seen, it knows about ${ofHundred(report.running.value)} words.`,
    `On a page of 250 words it underlines ${alarms < 1 ? 'fewer than one correct word' : alarms === 1 ? 'about 1 correct word' : `about ${alarms} correct words`}.`,
    // Exactly 0 means that there was no word to try a mistake in.
    report.typosCaught === 0
      ? 'It cannot be said yet how many typing mistakes it notices, because it knows no word of four letters or more.'
      : `It notices about ${ofHundred(report.typosCaught)} one-letter typing mistakes.`,
    `Measured on ${report.textWords} words of text.`,
  ];
}

function authorsOf(project: Project): string {
  return project.info.authors.map(oneLine).filter(Boolean).join(', ') || `the makers of the ${languageName(project)} dictionary`;
}

function readme(input: PackageInput, howTo: readonly string[]): string {
  const { project, report, date, compiled } = input;
  const { info } = project;
  const licence = licenceOf(info.licence);
  const section = (title: string, lines: readonly string[]): string => `${title}\n${'-'.repeat(title.length)}\n${lines.join('\n')}\n`;
  return [
    `${dictionaryTitle(project)}\n${'='.repeat([...dictionaryTitle(project)].length)}\n` +
      `Language: ${languageName(project)}, ${project.language.tag}\nVersion ${oneLine(info.version)}, ${oneLine(date)}\n`,
    ...(isDraft(report) ? [`${DRAFT_NOTICE}\n`] : []),
    ...(plainLines(info.description) === '' ? [] : [`${plainLines(info.description)}\n`]),
    section('How to use it', howTo),
    section('How good it is', [...reportInWords(report), `It accepts ${compiled.stats.accepts} words.`, NOT_WRONG]),
    section('Who made it', [
      authorsOf(project),
      ...(info.homepage ? [oneLine(info.homepage)] : []),
      'The texts it learned from are listed in SOURCES.txt.',
    ]),
    section('Licence', [licence.name === '' ? 'The makers have not chosen a licence yet. Ask them before you pass this on.' : licence.name, 'See LICENSE.txt.']),
    'Made with Spellseed, a free tool that lets speakers of any language grow a spell checker from their own text.\n',
  ].join('\n');
}

function licenceFile({ project, date }: PackageInput): string {
  const licence = licenceOf(project.info.licence);
  const owners = authorsOf(project);
  const head = `${dictionaryTitle(project)}\nby ${owners}\n\n`;
  if (licence.name === '') {
    return `${head}The makers have not chosen a licence yet. Without one, nobody else has permission to copy or change this dictionary.\n`;
  }
  const full = licenceText(project.info.licence, owners, date.slice(0, 4));
  return `${head}This dictionary is released under this licence: ${licence.name}\n${licence.url === null ? '' : `${licence.url}\n`}${full === null ? '' : `\n${full}`}`;
}

/** Not in it: who gave permission and on what terms. That is a note for those who work on the project, with names and more. */
function sourcesFile({ project }: PackageInput): string {
  const line = (name: string, value: string | undefined): string[] => (value?.trim() ? [`  ${name}: ${oneLine(value)}`] : []);
  const entries = project.sources.map((source) => [
    `- ${oneLine(source.title)}`,
    ...line('Author', source.author),
    ...line('Licence of the text', source.licence),
    `  Words: ${source.words}`,
  ].join('\n'));
  return [
    `Texts that ${dictionaryTitle(project)} learned its words from.`,
    'Only single words were taken from them. The texts themselves are not in this package.',
    '',
    ...(entries.length === 0 ? ['No texts are listed.'] : entries),
    '',
  ].join('\n');
}

/** The papers that go into every archive. */
export function papers(input: PackageInput, howTo: readonly string[]): [string, string][] {
  const report = reportToShare(input.report);
  return [
    ['README.txt', readme(input, howTo)],
    ['LICENSE.txt', licenceFile(input)],
    ['SOURCES.txt', sourcesFile(input)],
    ...(report === null ? [] : [['report.json', reportToJson(report)] as [string, string]]),
  ];
}
