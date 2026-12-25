import { mkdirSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { isDraft } from '@spellseed/core';
import {
  canBeListed, dictionaryFiles, libreOfficeSteps, reportToShare, toHtmlChecker, toHunspellZip, toKeymanTsv, toOxt, toReportJson, toWordList, toXpi,
  type PackageFile, type PackageInput,
} from '@spellseed/exporters';
import type { Command } from '../command.ts';
import { UsageError } from '../errors.ts';
import { explainFileError } from '../files/errors.ts';
import { locate, look } from '../files/paths.ts';
import type { OpenProject } from '../files/project.ts';
import { writeFileSafely } from '../files/write.ts';
import { openWithTexts, TEXT_OPTION } from '../project/open.ts';
import { verdictOn } from '../project/report-text.ts';
import { View } from '../project/view.ts';
import type { Surroundings } from '../surroundings.ts';
import { harmless, number, quoted } from '../terminal.ts';
import { today } from '../today.ts';

interface Format {
  /** What the file is for, in the words of somebody who has never heard of it. */
  about: string;
  make(input: PackageInput): PackageFile[];
}

const FORMATS = {
  oxt: { about: 'for LibreOffice and OpenOffice', make: (input) => [toOxt(input)] },
  xpi: { about: 'for Firefox, once Mozilla has signed it, and for Thunderbird', make: (input) => [toXpi(input)] },
  html: { about: 'a page that checks spelling by itself, for anybody with a browser', make: (input) => [toHtmlChecker(input)] },
  zip: { about: 'the dictionary with licence and instructions, for macOS, GNOME and other programs', make: (input) => [toHunspellZip(input)] },
  hunspell: { about: 'the bare Hunspell dictionary, for programmers', make: dictionaryFiles },
  txt: { about: 'all accepted words, one on each line', make: (input) => (canBeListed(input) ? [toWordList(input)] : []) },
  keyman: { about: 'a word list for Keyman keyboards', make: (input) => (canBeListed(input) ? [toKeymanTsv(input)] : []) },
  report: { about: 'the report card, for programs', make: (input) => (reportToShare(input.report) === null ? [] : [toReportJson(input)]) },
} as const satisfies Record<string, Format>;

type FormatName = keyof typeof FORMATS;
const FORMAT_NAMES = Object.keys(FORMATS) as FormatName[];

interface Written {
  format: FormatName;
  file: string;
  bytes: number;
}

function defaultFolder({ file, isFolder, name }: OpenProject): string {
  return isFolder ? path.join(name, 'dist') : path.join(path.dirname(name), `${path.basename(file).replace(/\.spellseed$/i, '')}-dictionary`);
}

const isInside = (folder: string, file: string): boolean => file.startsWith(folder + path.sep);

function sameContent(file: string, content: Uint8Array): boolean {
  return look(file)?.size === content.length && readFileSync(file).equals(content);
}

/** Files of an earlier version, or of the draft before this one. Somebody could install them by mistake. */
function leftOver(folder: string, written: readonly string[]): string[] {
  const ours = /^(.+)-(?:spelling|hunspell|checker|words|keyman|report)-[\d.]+?(?:-draft)?\.(?:oxt|xpi|zip|html|txt|tsv|json)$/;
  const tags = new Set(written.map((name) => ours.exec(name)?.[1]));
  return readdirSync(folder).filter((name) => !written.includes(name) && ours.test(name) && tags.has(ours.exec(name)?.[1]));
}

function writeAll(files: readonly PackageFile[], out: string, mayReplace: boolean, around: Surroundings): void {
  const folder = locate(out, around);
  const inTheWay = files.filter(({ name, bytes }) => look(path.join(folder, name)) !== null && !sameContent(path.join(folder, name), bytes));
  if (inTheWay.length > 0 && !mayReplace) {
    throw new UsageError(
      `In ${out} there ${inTheWay.length === 1 ? 'is a file' : 'are files'} of the same name with other content: ${inTheWay.map(({ name }) => name).join(', ')}.`,
      'Add --force to replace them, or choose another folder with --out.',
    );
  }
  try {
    mkdirSync(folder, { recursive: true });
  } catch (error) {
    throw explainFileError(error, out, 'written', around.platform);
  }
  for (const { name, bytes } of files) writeFileSafely(path.join(folder, name), bytes, path.join(out, name), around.platform);
}

export const buildCommand: Command = {
  name: 'build',
  usage: '<project>',
  summary: 'Make the files to install and share.',
  about: [
    'Writes the dictionary for LibreOffice, Firefox, Keyman and others, and a page that works in any browser. It measures the dictionary first, and marks everything as a draft as long as the grade is below usable.',
    'The files go into the folder dist inside the project, or next to a project that is a single file.',
    `Formats: ${FORMAT_NAMES.map((name) => `${name} (${FORMATS[name].about})`).join('; ')}.`,
  ],
  options: [
    { name: 'out', value: '<folder>', about: 'Where to write the files.' },
    { name: 'format', value: '<format>', many: true, about: 'Only this format. Can be given several times. Without it, all are made.' },
    { name: 'force', about: 'Replace files outside of the project.' },
    TEXT_OPTION,
  ],
  examples: [
    { line: 'spellseed build welsh', about: 'Everything, into welsh/dist.' },
    { line: 'spellseed build welsh --format oxt --out .', about: 'Only the LibreOffice extension, into the current folder.' },
  ],
  takes: { atLeast: 1, atMost: 1 },

  run(args, around) {
    const wanted = args.texts('format').flatMap((text) => text.split(','));
    const unknown = wanted.find((name) => name !== 'all' && !Object.hasOwn(FORMATS, name));
    if (unknown !== undefined) throw new UsageError(`There is no format "${unknown}".`, `Possible: all, ${FORMAT_NAMES.join(', ')}.`);
    const formats = wanted.length === 0 || wanted.includes('all') ? FORMAT_NAMES : FORMAT_NAMES.filter((name) => wanted.includes(name));

    const open = openWithTexts(args, around);
    const view = new View(open.project);
    const { compiled, lexicon } = view;
    if (compiled.stats.accepts === 0) {
      throw new UsageError('There is not one word in this dictionary yet.', `See what is missing with: spellseed status ${quoted(open.name)}`);
    }
    const { report } = view.report;
    const input: PackageInput = { project: open.project, compiled, report, date: today(around.env), lexicon };

    const made = formats.flatMap((format) => FORMATS[format].make(input).map((file) => ({ format, file })));
    const out = args.text('out') ?? defaultFolder(open);
    const folder = locate(out, around);
    writeAll(made.map(({ file }) => file), out, args.has('force') || (open.isFolder && isInside(open.file, folder)), around);
    const written: Written[] = made.map(({ format, file }) => ({ format, file: path.join(out, file.name), bytes: file.bytes.length }));
    const old = leftOver(folder, made.map(({ file }) => file.name));

    return {
      data: {
        project: open.name, folder: out, files: written, dictionary: compiled.stats, warnings: compiled.warnings,
        grade: report?.grade ?? null, draft: isDraft(report), earlierFiles: old,
      },
      print(terminal) {
        terminal.line(`Wrote ${written.length === 1 ? 'one file' : `${written.length} files`} to ${out}`);
        terminal.line();
        for (const format of formats) {
          const files = made.filter((one) => one.format === format).map(({ file }) => file.name);
          if (files.length === 0) continue;
          terminal.line(`  ${files.join('  ')}`);
          terminal.text(FORMATS[format].about, 4);
        }
        terminal.line();
        const verdict = report === null ? 'How good it is could not be measured, because there is no text to measure with.' : verdictOn(report);
        terminal.text(`It accepts ${number(compiled.stats.accepts)} words. ${verdict}`);
        if (isDraft(report)) terminal.text('All files say that this is a draft.');
        for (const warning of compiled.warnings) terminal.text(harmless(warning));
        if (old.length > 0) terminal.text(`Still there from an earlier build: ${old.join(', ')}`);
        const oxt = made.find(({ format }) => format === 'oxt');
        if (oxt !== undefined) {
          terminal.line();
          terminal.heading(`To install ${oxt.file.name} in LibreOffice`);
          for (const step of libreOfficeSteps(input)) terminal.text(step, 2, 5);
        }
      },
    };
  },
};
