import { lintHunspell, parseHunspell, DictionaryError, type LintIssue } from '@spellseed/core';
import type { Command } from '../command.ts';
import { CliError, FINE, PROBLEM_FOUND } from '../errors.ts';
import { readBytes } from '../files/read.ts';
import type { Surroundings } from '../surroundings.ts';
import { count, harmless, number } from '../terminal.ts';

/** Reads the two halves of a dictionary, in whichever order they were named. */
export function readDictionary(first: string, second: string, around: Surroundings): { aff: Uint8Array; dic: Uint8Array; affName: string; dicName: string } {
  const isSwapped = /\.dic$/i.test(first) && /\.aff$/i.test(second);
  const [affName, dicName] = isSwapped ? [second, first] : [first, second];
  return { aff: readBytes(affName, around), dic: readBytes(dicName, around), affName, dicName };
}

const SEVERITIES = ['error', 'warning', 'note'] as const satisfies readonly LintIssue['severity'][];

export const lintCommand: Command = {
  name: 'lint',
  usage: '<file.aff> <file.dic>',
  summary: 'Look for mistakes in the files of a Hunspell dictionary.',
  about: [
    'Finds what makes Hunspell lose words or do something other than its authors wanted: wrong counts, rules that can never apply, words listed twice, letters in a form that will not match what people type.',
    'It is for dictionaries from anywhere, not only for those made here. Errors lose words, warnings are very likely mistakes, notes are worth knowing.',
  ],
  options: [{ name: 'strict', about: 'End with exit code 1 for warnings too, not only for errors.' }],
  examples: [{ line: 'spellseed lint cy_GB.aff cy_GB.dic', about: 'Check a dictionary before sending a change to its authors.' }],
  takes: { atLeast: 2, atMost: 2 },

  run(args, around) {
    const { aff, dic, affName, dicName } = readDictionary(args.rest[0]!, args.rest[1]!, around);
    let issues: LintIssue[];
    let entries: number;
    try {
      const model = parseHunspell(aff, dic);
      issues = lintHunspell(model);
      entries = model.entries.length;
    } catch (error) {
      if (error instanceof DictionaryError) throw new CliError(`This dictionary cannot be read. ${error.message}`);
      throw error;
    }
    const found = Object.fromEntries(SEVERITIES.map((severity) => [severity, issues.filter((issue) => issue.severity === severity).length])) as
      Record<LintIssue['severity'], number>;
    const failed = found.error > 0 || (args.has('strict') && found.warning > 0);
    return {
      exitCode: failed ? PROBLEM_FOUND : FINE,
      data: { aff: affName, dic: dicName, entries, errors: found.error, warnings: found.warning, notes: found.note, issues },
      print(terminal) {
        for (const severity of SEVERITIES) {
          const some = issues.filter((issue) => issue.severity === severity);
          if (some.length === 0) continue;
          terminal.heading(count(some.length, severity));
          for (const { file, line, text } of some) {
            terminal.text(`${file === 'aff' ? affName : dicName}${line === null ? '' : `:${line}`}  ${harmless(text)}`, 2, 4);
          }
          terminal.line();
        }
        terminal.line(issues.length === 0 ? `Nothing to complain about in ${number(entries)} entries.` : `Looked at ${number(entries)} entries.`);
      },
    };
  },
};
