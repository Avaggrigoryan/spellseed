import { openDifferences, settleDifferences, type Difference, type DifferenceChoice, type Project } from '@spellseed/core';
import type { Command } from '../command.ts';
import { UsageError } from '../errors.ts';
import { openProject, saveProject } from '../files/project.ts';
import { asQuestion, choiceOf, hasOrigins } from '../project/differences.ts';
import { count, harmless, number, quoted, type Terminal } from '../terminal.ts';
import { today } from '../today.ts';

const SHOWN = 20;
const LETTERS = ['a', 'b', 'keep'] as const;
type Letter = (typeof LETTERS)[number];

/** Reads answers such as 1a, 2b and 3keep. */
function readAnswers(typed: readonly string[], open: readonly Difference[]): Map<Difference, Letter> {
  const answers = new Map<Difference, Letter>();
  for (const text of typed) {
    const [, place, letter] = /^(\d+)(a|b|keep)$/i.exec(text) ?? [];
    if (place === undefined) throw new UsageError(`"${text}" is not an answer.`, 'Write the number of the question and the letter of the answer, for example: 1a 2b 3keep');
    const difference = open[Number(place) - 1];
    if (difference === undefined) throw new UsageError(`There is no question ${place}.`, `The numbers go from 1 to ${open.length}.`);
    if (answers.has(difference)) throw new UsageError(`Question ${place} is answered twice.`);
    answers.set(difference, letter!.toLowerCase() as Letter);
  }
  return answers;
}

function printQuestions(terminal: Terminal, open: readonly Difference[], project: Project, name: string): void {
  if (open.length === 0) {
    terminal.line('There is nothing to settle.');
    return;
  }
  terminal.heading(`${count(open.length, 'question')} on which two copies of this project had different answers`);
  open.slice(0, SHOWN).forEach((difference, i) => {
    const { question, a, b, keep } = asQuestion(difference, project);
    terminal.line();
    terminal.table([[number(i + 1), harmless(question)]], [], 0);
    terminal.table([['a', harmless(a)], ['b', harmless(b)], ['keep', harmless(keep)]], [], 4);
  });
  terminal.line();
  if (open.length > SHOWN) terminal.text(`${number(open.length - SHOWN)} more come after these.`);
  terminal.line('Answer with number and letter, as many as you like at once:');
  terminal.line(`  spellseed settle ${quoted(name)} 1a${open.length > 1 ? ' 2b' : ''}`);
}

export const settleCommand: Command = {
  name: 'settle',
  usage: '<project> [<answers...>]',
  summary: 'Settle what two merged copies disagree about.',
  about: [
    'When two people answered the same question differently, merging their copies leaves it open and keeps both answers with the project. This command lists these questions with their answers, a and b.',
    'Choose with the number of the question and the letter of the answer: 1a 2b. With keep, everything stays as it is now, and the question goes away. The numbers change after every answer, so give those you know at once.',
    'Settled questions are remembered. Merging the same copy again does not bring them back.',
  ],
  options: [
    { name: 'all', value: '<a|b|keep>', about: 'The same answer to all questions: a is what this project had, b what the other copies brought.' },
    { name: 'by', value: '<name>', about: 'Write a name next to the answers. Without it, they keep the names they came with.' },
  ],
  examples: [
    { line: 'spellseed settle welsh', about: 'What is there to settle?' },
    { line: 'spellseed settle welsh 1a 2b', about: 'The first answer to question 1, the second to question 2.' },
  ],
  takes: { atLeast: 1 },

  run(args, around) {
    const [name, ...typed] = args.rest as [string, ...string[]];
    const source = openProject(name, around);
    const open = openDifferences(source.project);
    const answers = readAnswers(typed, open);
    const rest = args.oneOf('all', LETTERS);
    // Where nothing says which copy an answer is from, a and b would be a lottery.
    const forAll = rest === undefined ? [] : open.filter((difference) => !answers.has(difference) && (rest === 'keep' || hasOrigins(difference)));
    for (const difference of forAll) answers.set(difference, rest!);

    if (answers.size === 0) {
      return {
        data: { project: name, open: open.map((difference, i) => ({ number: i + 1, ...asQuestion(difference, source.project), difference })) },
        print(terminal) {
          printQuestions(terminal, open, source.project, name);
          if (rest !== undefined && open.length > 0) terminal.text(`--all ${rest} settled none of them, because nothing says which copy the answers are from.`);
        },
      };
    }
    const choices = [...answers].map(([difference, letter]): [Difference, DifferenceChoice] => [difference, choiceOf(difference, letter)]);
    const by = args.text('by');
    const project = settleDifferences(source.project, choices, by === undefined ? undefined : { by, at: today(around.env) });
    if ([...answers.values()].some((letter) => letter !== 'keep')) delete project.report;
    saveProject({ ...source, project }, around);
    const left = openDifferences(project).length;
    return {
      data: { project: name, settled: answers.size, left },
      print(terminal) {
        terminal.line(`Settled ${count(answers.size, 'question')}. ${left === 0 ? 'Nothing is left to settle.' : `${number(left)} ${left === 1 ? 'is' : 'are'} left:`}`);
        if (left > 0) terminal.line(`  spellseed settle ${quoted(name)}`);
        else terminal.text('Give the project to the others. When they merge it, nobody is asked the same things again.');
      },
    };
  },
};
