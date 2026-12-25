import {
  checkSources, describeOp, isDraft, openDifferences, reviewQueue, validateProject, type Project, type SourceNote, type WordState,
} from '@spellseed/core';
import type { Command } from '../command.ts';
import { FINE, PROBLEM_FOUND } from '../errors.ts';
import { openWithTexts, TEXT_OPTION } from '../project/open.ts';
import { verdictOn } from '../project/report-text.ts';
import { isCurrent, View } from '../project/view.ts';
import { count, harmless, number, ofHundred, quoted, type Terminal } from '../terminal.ts';

const NEXT_ANSWERS = 50;

/** What is odd about a text, in one sentence. The words themselves are judged by nobody here. */
function noteInWords(note: SourceNote): string {
  const lines = note.lines.length;
  switch (note.kind) {
    case 'repeated-lines':
      return `${count(lines, 'line')} ${lines === 1 ? 'is a repeat' : 'are repeats'}, such as a header on every page. Counted once.`;
    case 'foreign': {
      const names = new Intl.DisplayNames(['en'], { type: 'language' });
      return `${count(lines, 'line')} may be ${note.looksLike === undefined ? 'in another language' : names.of(note.looksLike)}.`;
    }
    case 'unlike-others':
      return 'Its letters are used unlike in the other texts. Is it the same language and spelling?';
    case 'mixed-apostrophes':
      return 'Several characters are used as an apostrophe. They are counted as the same one.';
    case 'mixed-scripts':
      return `${count(note.count, 'word')} with letters from two scripts that look alike.`;
    case 'mostly-symbols':
      return 'It has more numbers and signs than letters.';
    case 'short':
      return `It is very short: ${count(note.count, 'word')}.`;
  }
}

function printNotes(terminal: Terminal, project: Project, isFolder: boolean, notes: readonly SourceNote[]): void {
  if (notes.length === 0) return;
  terminal.line();
  terminal.heading('Worth a look');
  for (const note of notes) {
    const title = project.sources.find(({ id }) => id === note.source)?.title ?? note.source;
    terminal.text(`${harmless(title)}: ${noteInWords(note)}`, 2, 4);
    if (note.examples[0]) terminal.text(terminal.quiet(harmless(note.examples[0])), 4);
    if (note.kind === 'foreign') {
      terminal.text(isFolder
        ? `To leave them out, put this into "excludedLines" in spellseed.json: ${note.lines.map((line) => `"${line}"`).join(', ')}`
        : 'The app has a button for leaving them out.', 4);
    }
  }
}

export const statusCommand: Command = {
  name: 'status',
  usage: '<project>',
  summary: 'Show how far a project is and what to do next.',
  about: [
    'Shows the texts, how many words are settled and how many wait for an answer, the endings, the last report card, and anything that looks odd.',
    'Ends with exit code 1 when a part of the project is damaged, so that it can be used as a check.',
  ],
  options: [TEXT_OPTION],
  examples: [{ line: 'spellseed status welsh', about: 'Where are we?' }],
  takes: { atLeast: 1, atMost: 1 },

  run(args, around) {
    const { project, name, isFolder } = openWithTexts(args, around);
    const view = new View(project);
    const { lexicon, states, coverage, suspicions } = view;
    const byState: Record<WordState, number> = { yes: 0, auto: 0, open: 0, later: 0, no: 0 };
    for (const state of states) byState[state]++;
    const waiting = reviewQueue(lexicon, suspicions, states, 'useful', coverage.known).filter((id) => states[id] === 'open');
    const nextWords = waiting.slice(0, NEXT_ANSWERS).reduce((sum, id) => sum + lexicon.entries[id]!.count, 0);
    const nextShare = lexicon.totalTokens === 0 ? 0 : nextWords / lexicon.totalTokens;
    const notes = checkSources(project, lexicon);
    const problems = validateProject(project);
    const damaged = problems.filter(({ severity }) => severity === 'error');
    const toSettle = openDifferences(project).length;
    const report = project.report && isCurrent(project.report, view.compiled) ? project.report : null;

    return {
      exitCode: damaged.length > 0 ? PROBLEM_FOUND : FINE,
      data: {
        project: name,
        language: { tag: project.language.tag, name: project.language.name, englishName: project.language.englishName ?? null },
        title: project.info.title,
        version: project.info.version,
        texts: project.sources.map(({ id, title, words, text, shareText }) => ({ id, title, words, stored: text !== undefined, private: !shareText })),
        words: lexicon.totalTokens,
        differentWords: lexicon.entries.length,
        known: coverage.running,
        states: byState,
        waiting: waiting.length,
        toSettle,
        endings: project.patterns.map(({ id, name: title, ops, members, enabled }) => ({
          id, name: title, forms: ops.length, words: members.filter(({ verdict }) => verdict === 'yes').length, enabled,
        })),
        report,
        notes,
        problems,
      },
      print(terminal) {
        const { language, info, sources, patterns, review } = project;
        terminal.line(`${terminal.bold(harmless(info.title || language.name))}, ${harmless(language.englishName ?? language.name)} (${language.tag}), version ${harmless(info.version)}`);
        terminal.line();
        if (sources.length === 0) {
          terminal.line('There are no texts yet. Add some:');
          terminal.line(`  spellseed add ${quoted(name)} <files>`);
        } else {
          terminal.heading(`${count(sources.length, 'text')}, ${count(lexicon.totalTokens, 'word')}, ${number(lexicon.entries.length)} different ones`);
          terminal.table(sources.map(({ title, words, text, shareText }) => [
            harmless(title), number(words), text === undefined ? 'private, not stored here' : shareText ? '' : 'private',
          ]), [{}, { right: true }]);

          terminal.line();
          terminal.heading('Words');
          terminal.table([
            [number(byState.yes), 'accepted by people'],
            ...(review.autoAccept ? [[number(byState.auto), `accepted without asking: seen ${count(review.autoMinCount, 'time')} or more, and nothing odd about them`]] : []),
            [number(byState.no), 'refused'],
            [number(byState.later), 'put off until later'],
            [number(waiting.length), 'waiting for an answer'],
          ], [{ right: true }]);
          terminal.line();
          terminal.text(`The dictionary knows ${ofHundred(coverage.running)} words of these texts.` +
            (waiting.length > 0 ? ` The next ${number(Math.min(NEXT_ANSWERS, waiting.length))} answers are about ${ofHundred(nextShare)}.` : ''));
        }

        if (patterns.length > 0) {
          terminal.line();
          terminal.heading('Endings');
          terminal.table(patterns.map(({ name: title, ops, members, enabled }) => [
            harmless(title), count(members.filter(({ verdict }) => verdict === 'yes').length, 'word'),
            `${harmless(ops.map((op) => describeOp(op).short).join(', '))}${enabled ? '' : ' (switched off)'}`,
          ]), [{}, { right: true }]);
        }

        printNotes(terminal, project, isFolder, notes);
        if (problems.length > 0) {
          terminal.line();
          terminal.heading(damaged.length > 0 ? 'To put right' : 'Good to know');
          for (const { message, path } of problems) terminal.text(`${harmless(message)} [${harmless(path)}]`, 2, 4);
        }

        terminal.line();
        if (report !== null) {
          terminal.text(`Last report card: ${verdictOn(report)}`);
        } else if (sources.length > 0) {
          terminal.text('How good is it? It has not been measured since the last change.');
        }
        if (sources.length > 0) printNextStep(terminal, name, { toSettle, waiting: waiting.length, patterns: patterns.length }, isDraft(report));
      },
    };
  },
};

interface Counts {
  toSettle: number;
  waiting: number;
  patterns: number;
}

function printNextStep(terminal: Terminal, name: string, { toSettle, waiting, patterns }: Counts, isUnfinished: boolean): void {
  const project = quoted(name);
  terminal.line();
  terminal.heading('Next');
  terminal.table([
    ...(toSettle > 0 ? [[`spellseed settle ${project}`, `${count(toSettle, 'question')} on which merged copies disagree`]] : []),
    ...(waiting > 0 ? [[`spellseed words ${project}`, 'answer for the words that are waiting']] : []),
    ...(patterns === 0 ? [[`spellseed teach ${project}`, 'see which endings the texts suggest']] : []),
    [`spellseed measure ${project}`, 'see how well it does on new text'],
    [`spellseed build ${project}`, isUnfinished ? 'make the files to install, marked as a draft' : 'make the files to install'],
  ]);
}
