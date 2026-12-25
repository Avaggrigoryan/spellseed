import path from 'node:path';
import { auditText, defaultLanguage, isLanguageTag, writingFit } from '@spellseed/core';
import { createEngine } from '@spellseed/engine';
import type { Command } from '../command.ts';
import { CliError, UsageError } from '../errors.ts';
import { printFigures } from '../project/report-text.ts';
import { count, harmless, number, ofHundred } from '../terminal.ts';
import { readText, textFiles } from './add.ts';
import { readDictionary } from './lint.ts';
import { gradeCheck, MIN_GRADE_OPTION } from './measure.ts';

const SHOWN = 20;

/** "cy_GB.dic" and "LANG cy_GB" both say what the dictionary is for. */
function languageOf(dicName: string, aff: Uint8Array): string | undefined {
  const fromName = /^([a-z]{2,3}(?:[-_][a-z0-9]{1,8})*)\.dic$/i.exec(path.basename(dicName.replaceAll('\\', '/')))?.[1];
  const fromFile = /^LANG[ \t]+(\S+)/m.exec(new TextDecoder('latin1').decode(aff))?.[1];
  return [fromName, fromFile].map((tag) => tag?.replaceAll('_', '-')).find((tag) => tag !== undefined && isLanguageTag(tag));
}

export const auditCommand: Command = {
  name: 'audit',
  usage: '<file.aff> <file.dic> <texts...>',
  summary: 'Try an existing dictionary on real text: how much does it know?',
  about: [
    'Runs Hunspell with this dictionary over your texts and counts the words it would underline. The dictionary can come from anywhere.',
    'Use text that is written carefully and that the dictionary was not made from. Every word it does not know counts as correct, so mistakes in the text make the dictionary look a little worse than it is.',
  ],
  options: [
    { name: 'language', value: '<tag>', about: 'Language of the texts, when the name of the files does not say it.' },
    { name: 'encoding', value: '<name>', about: 'How the letters of the texts are stored, for old files that are not Unicode.' },
    { name: 'limit', value: '<number>', about: `How many of the underlined words to list. ${SHOWN} if you do not say.` },
    MIN_GRADE_OPTION,
  ],
  examples: [{ line: 'spellseed audit cy_GB.aff cy_GB.dic news/*.txt', about: 'How would this dictionary do on the news?' }],
  takes: { atLeast: 3 },

  async run(args, around) {
    const check = gradeCheck(args);
    const limit = args.whole('limit', 0) ?? SHOWN;
    const [first, second, ...typed] = args.rest as [string, string, ...string[]];
    const { aff, dic, dicName } = readDictionary(first, second, around);
    const tag = args.text('language') ?? languageOf(dicName, aff);
    if (tag === undefined) throw new UsageError('Which language is this dictionary for?', 'Add --language <tag>, for example: --language cy');
    if (!isLanguageTag(tag)) throw new UsageError(`"${tag}" is not a language tag.`, 'Examples: cy, lad, az-Arab.');
    const { files } = textFiles(typed, around);
    const text = files.map((file) => readText(file, args.text('encoding'), around).text).join('\n\n');

    const engine = await createEngine(aff, dic, { wasmBinary: around.assets.hunspellWasm() }).catch((error: Error) => {
      throw new CliError(`${error.message}`, `See what is wrong with it: spellseed lint ${first} ${second}`);
    });
    const report = auditText((word) => engine.check(word), text, defaultLanguage(tag));
    engine.dispose();
    if (report === null) throw new UsageError('There are no words in these texts.');

    return {
      exitCode: check.exitCode(report.grade),
      data: { dictionary: dicName, texts: files, report },
      print(terminal) {
        printFigures(terminal, report, 'text like this');
        terminal.line();
        terminal.text(`Tried on ${count(report.textWords, 'word')} of text, ${number(report.distinctWords)} different ones. It knows ${ofHundred(report.running.value)} words.`);
        if (writingFit(tag).fit === 'poor') terminal.text('This language is usually written without spaces between words, so counting words like this says little about it.');
        const { unknown } = report;
        if (unknown.length > 0 && limit > 0) {
          terminal.line();
          terminal.heading(`Not in the dictionary: ${count(unknown.length, 'different word')}${unknown.length > limit ? `, here the ${number(limit)} most frequent` : ''}`);
          terminal.table(unknown.slice(0, limit).map(({ word, count: seen }) => [number(seen), terminal.underlined(harmless(word))]), [{ right: true }]);
        }
        check.print(terminal, report.grade);
      },
    };
  },
};
