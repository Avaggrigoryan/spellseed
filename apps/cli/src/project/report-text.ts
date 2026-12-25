import { ENOUGH_TEXT, type Grade, type ReportCard } from '@spellseed/core';
import { count, number, ofHundred, type Terminal } from '../terminal.ts';

/** The report card for people who read it in a terminal. What the numbers mean exactly is in spec/report-card.md. */

export const GRADES = ['draft', 'usable', 'strong'] as const;

/** Worst first. "not-enough-text" is below all grades that can be asked for. */
const ORDER: readonly Grade[] = ['not-enough-text', ...GRADES];

export const isBelow = (grade: Grade, least: Grade): boolean => ORDER.indexOf(grade) < ORDER.indexOf(least);

const TOO_EARLY = 'There is not enough text yet to say how good it is.';

const GRADE_IN_WORDS: Record<Exclude<Grade, 'not-enough-text'>, string> = {
  draft: 'It is still a draft.',
  usable: 'It is good enough to use.',
  strong: 'It is very good.',
};

type Judged = Pick<ReportCard, 'grade' | 'running'>;

/** One or two sentences, for commands that are about something else. */
export function verdictOn({ grade, running }: Judged): string {
  return grade === 'not-enough-text' ? TOO_EARLY : `${GRADE_IN_WORDS[grade]} In new text it knows ${ofHundred(running.value)} words.`;
}

function whyThisGrade({ grade, running }: Judged): string {
  if (grade === 'usable') return 'That means: it knows at least 90 of 100 words and notices at least 85 of 100 typing mistakes.';
  if (grade === 'strong') return 'That means: it knows at least 97 of 100 words and notices at least 90 of 100 typing mistakes.';
  return running.value < 0.9
    ? 'As long as a dictionary knows fewer than 90 of 100 words, it underlines so much that people switch it off.'
    : 'It knows enough words, but it should notice at least 85 of 100 typing mistakes.';
}

const PAGE = 250;
const WORDS_IN_LINE = 25;

/** A page as a picture: one mark for every word, underlined ones spread evenly. */
function printPage(terminal: Terminal, underlined: number): void {
  const upTo = (words: number): number => Math.floor((words * underlined) / PAGE);
  const marks = Array.from({ length: PAGE }, (_, i) => upTo(i + 1) > upTo(i));
  for (let at = 0; at < PAGE; at += WORDS_IN_LINE) {
    terminal.line(`  ${marks.slice(at, at + WORDS_IN_LINE).map((mark) => (mark ? terminal.underlined('~~') : '--')).join(' ')}`);
  }
}

export type Figures = Pick<ReportCard, 'grade' | 'textWords' | 'running' | 'falseAlarmsPerPage' | 'typosCaught'>;

/** `text` is what the numbers are about: "new text", "this text". */
export function printFigures(terminal: Terminal, figures: Figures, text: string): void {
  const { grade, textWords, running, falseAlarmsPerPage, typosCaught } = figures;
  if (grade === 'not-enough-text') {
    terminal.line(terminal.bold(TOO_EARLY));
    terminal.text(`There are ${count(textWords, 'word')} of text, and it takes ${number(ENOUGH_TEXT)}. With less than that, one text more or less changes everything, and any number would be a guess.`);
    return;
  }
  terminal.line(terminal.bold(GRADE_IN_WORDS[grade]));
  terminal.text(whyThisGrade(figures));
  terminal.line();
  const alarms = Math.round(falseAlarmsPerPage);
  terminal.text(`A page of ${PAGE} words of ${text}, with ${alarms === 0 && falseAlarmsPerPage > 0 ? 'fewer than one correct word' : count(alarms, 'correct word')} underlined:`);
  terminal.line();
  printPage(terminal, alarms);
  terminal.line();
  terminal.table([
    [ofHundred(running.value), `words of ${text} are known (${Math.round(running.low * 100)} in the worst part that was tried, ${Math.round(running.high * 100)} in the best)`],
    [ofHundred(typosCaught), 'typing mistakes of one letter are noticed'],
  ], [{ right: true }]);
}

export function printCurve(terminal: Terminal, { grade, curve, forecastDouble }: ReportCard): void {
  if (grade === 'not-enough-text' || curve.length < 2) return;
  terminal.line();
  terminal.heading('What more text brings');
  terminal.table([
    ...curve.map(({ words, running }) => [`${number(words)} words of text`, `${ofHundred(running)} known`]),
    ...(forecastDouble === null ? [] : [[`${number(curve.at(-1)!.words * 2)} words of text`, `about ${ofHundred(forecastDouble)}, if they are like these and reviewed as well`]]),
  ], [{ right: true }]);
}
