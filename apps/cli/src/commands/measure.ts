import type { Grade } from '@spellseed/core';
import type { Arguments, Command, OptionSpec } from '../command.ts';
import { FINE, PROBLEM_FOUND, UsageError, type ExitCode } from '../errors.ts';
import { saveProject } from '../files/project.ts';
import { openWithTexts, TEXT_OPTION } from '../project/open.ts';
import { GRADES, isBelow, printCurve, printFigures } from '../project/report-text.ts';
import { View } from '../project/view.ts';
import { count, harmless, number, quoted, type Terminal } from '../terminal.ts';

export const MIN_GRADE_OPTION: OptionSpec = {
  name: 'min-grade',
  value: '<grade>',
  about: `End with exit code ${PROBLEM_FOUND} when the grade is below this one: ${GRADES.join(', ')}. For automatic checks.`,
};

const HELD_OUT = {
  sources: 'Whole texts were held back, so the numbers should carry over to other texts of the same kind.',
  passages: 'There are fewer than five texts of some length, so passages of them were held back. New texts about something else will do worse than this.',
} as const;

/** Reads --min-grade, and returns what follows from it once the grade is known. */
export function gradeCheck(args: Arguments): { exitCode(grade: Grade): ExitCode; print(terminal: Terminal, grade: Grade): void } {
  const least = args.oneOf('min-grade', GRADES);
  const fails = (grade: Grade): boolean => least !== undefined && isBelow(grade, least);
  return {
    exitCode: (grade) => (fails(grade) ? PROBLEM_FOUND : FINE),
    print(terminal, grade) {
      if (!fails(grade)) return;
      terminal.line();
      terminal.line(`This is below the grade that was asked for: ${least}.`);
    },
  };
}

export const measureCommand: Command = {
  name: 'measure',
  usage: '<project>',
  summary: 'See how well the dictionary will do on text it has never seen.',
  about: [
    'Parts of your texts are held back in turn, and the program checks how many of their words a dictionary made from the rest would know. It also makes 10,000 typing mistakes and counts how many are noticed.',
    'The result is kept in the project as its report card. How each number is worked out is written down in spec/report-card.md.',
  ],
  options: [
    MIN_GRADE_OPTION,
    { name: 'no-save', about: 'Do not write the report card into the project.' },
    TEXT_OPTION,
  ],
  examples: [
    { line: 'spellseed measure welsh', about: 'The report card.' },
    { line: 'spellseed measure welsh --min-grade usable', about: 'For a script that should stop when the dictionary got worse.' },
  ],
  takes: { atLeast: 1, atMost: 1 },

  run(args, around) {
    const check = gradeCheck(args);
    const open = openWithTexts(args, around);
    const { project, name } = open;
    const view = new View(project);
    const { report, fromProject, missingTexts } = view.report;
    if (report === null) {
      throw new UsageError(
        'There is no text to measure with.',
        missingTexts.length > 0
          ? 'The texts of this project are private. Name the files again with --text <file>.'
          : `Add some first: spellseed add ${quoted(name)} <files>`,
      );
    }
    if (!args.has('no-save') && !fromProject) {
      project.report = report;
      saveProject(open, around, view.lexicon);
    }
    return {
      exitCode: check.exitCode(report.grade),
      data: { project: name, report, fromProject, missingTexts },
      print(terminal) {
        printFigures(terminal, report, 'text it has never seen');
        printCurve(terminal, report);
        terminal.line();
        if (report.grade !== 'not-enough-text') {
          terminal.text(`Measured on ${count(report.textWords, 'word')} of text, ${number(report.distinctWords)} different ones. ${HELD_OUT[report.heldOut]}`);
        }
        if (missingTexts.length > 0) {
          const titles = missingTexts.map(harmless).join(', ');
          terminal.text(fromProject
            ? `These numbers were worked out earlier, when all texts were there. Not here now: ${titles}.`
            : `Measured without these private texts, which would change the numbers: ${titles}. Name their files with --text <file>.`);
        }
        check.print(terminal, report.grade);
      },
    };
  },
};
