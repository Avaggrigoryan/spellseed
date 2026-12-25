import {
  BULK_SCORE, describeOp, findCandidates, formsOf, rowsToCheck, suggestEndings, wordKey, type EndingSuggestion, type Pattern, type PatternCandidate, type Project,
} from '@spellseed/core';
import type { Command, Outcome } from '../command.ts';
import { UsageError } from '../errors.ts';
import { saveProject, type OpenProject } from '../files/project.ts';
import { addMembers, teach, type Taught } from '../project/endings.ts';
import { openWithTexts, TEXT_OPTION } from '../project/open.ts';
import { knownNow, View } from '../project/view.ts';
import { asWord } from '../project/words.ts';
import type { Surroundings } from '../surroundings.ts';
import { count, harmless, number, ofHundred, quoted, type Terminal } from '../terminal.ts';

const SHOWN = 20;
/** How many words the program is unsure about are put forward at a time. */
const UNSURE_SHOWN = 12;

function needWord(typed: string, { language }: Project): string {
  const word = asWord(typed, language);
  if (word !== null) return word;
  throw new UsageError(`"${typed}" is not one word in this language.`, `Which signs belong to words is set in spellseed.json: "wordChars" is ${JSON.stringify(language.wordChars)}.`);
}

/** Forms in brackets occur nowhere in the texts. */
function formsInWords({ forms, seen }: PatternCandidate): string {
  return forms.filter((form) => form !== null).map((form) => (seen.includes(form) ? form : `(${form})`)).join(', ');
}

function printCandidates(terminal: Terminal, candidates: readonly PatternCandidate[]): void {
  terminal.table(candidates.map((candidate) => [harmless(candidate.word), harmless(formsInWords(candidate))]));
}

function suggest(open: OpenProject): Outcome {
  const { project, name } = open;
  const view = new View(project);
  const suggestions = suggestEndings(view.lexicon, view.states, { casing: project.language.casing, patterns: project.patterns });
  return {
    data: { project: name, suggestions },
    print(terminal) {
      if (suggestions.length === 0) {
        terminal.text('The texts do not suggest any endings. Teach one yourself, with a word and its forms:');
        terminal.line(`  spellseed teach ${quoted(name)} <word> <form> <form>`);
        return;
      }
      terminal.text('These beginnings and endings come off many words of the texts and leave another word. The program knows nothing about grammar, so some of them will be chance.');
      terminal.line();
      terminal.table(suggestions.map((suggestion) => [
        harmless(describeOp(suggestion.op).short), count(suggestion.pairs, 'word'), harmless(examplesOf(suggestion)),
      ]), [{}, { right: true }]);
      terminal.line();
      const example = suggestions[0]!.examples[0]!;
      terminal.line('Take a word you know well and teach it with all its forms:');
      terminal.line(`  spellseed teach ${quoted(name)} ${example.base} ${example.form} ...`);
    },
  };
}

const examplesOf = ({ examples }: EndingSuggestion): string => examples.slice(0, 3).map(({ base, form }) => `${base} → ${form}`).join(', ');

export const teachCommand: Command = {
  name: 'teach',
  usage: '<project> [<word> <forms...>]',
  summary: 'Teach endings with one word and its forms.',
  about: [
    'Write a word and the forms it takes. The program works out what changes, and looks in the texts for other words that change in the same way.',
    'It shows those words first and accepts none of them. If the list is good, run the command again with --accept-similar, and --except for the words that do not belong. Then all their forms are in the dictionary, also those that occur in no text.',
    'For the words it is not sure about, name the ones that belong with --also and the others with --except. Every answer makes it surer about the rest.',
    'Teaching the same word again adds forms to it. Without a word, the command shows the endings that the texts suggest.',
  ],
  options: [
    { name: 'accept-similar', about: `Accept the similar words the program is at least ${ofHundred(BULK_SCORE)} sure about.` },
    { name: 'also', value: '<words>', many: true, about: 'Accept these words with all their forms. Several are written with commas: --also kitap,kapı' },
    { name: 'except', value: '<words>', many: true, about: 'Leave these words out, and do not suggest them for these endings again.' },
    { name: 'forget', about: 'Forget what was taught with this word.' },
    TEXT_OPTION,
  ],
  examples: [
    { line: 'spellseed teach turkish ev evler evde evden', about: 'The word for house, and three of its forms.' },
    { line: 'spellseed teach turkish ev evler evde evden --accept-similar --except et', about: 'The same, for all similar words but one.' },
    { line: 'spellseed teach turkish', about: 'What do the texts suggest?' },
  ],
  takes: { atLeast: 1 },

  run(args, around) {
    const open = openWithTexts(args, around);
    const { project } = open;
    const [, typedBase, ...typedForms] = args.rest;
    if (typedBase === undefined) return suggest(open);
    const base = needWord(typedBase, project);
    if (args.has('forget')) return forget(open, base, around);

    const isKnown = project.patterns.some(({ example }) => example.base === base);
    if (typedForms.length === 0 && !isKnown) {
      throw new UsageError(`Which forms does ${base} take?`, `Write them after it: spellseed teach ${quoted(open.name)} ${base} <form> <form>`);
    }
    const before = new View(project);
    const knownBefore = before.coverage.running;
    const taught = teach(project, base, typedForms.map((form) => needWord(form, project)));

    const view = before.after(project);
    const { casing } = project.language;
    const all = findCandidates(taught.pattern, view.lexicon, { casing, states: view.states, decisions: project.decisions });
    const named = (option: string): string[] => [...new Set(args.texts(option).flatMap((words) => words.split(',')).filter(Boolean).map((word) => needWord(word, project)))];
    const [chosen, excluded] = [named('also'), named('except')];
    for (const word of chosen) checkChoice(word, taught, excluded, project);
    const isAnswered = new Set([...chosen, ...excluded].map((word) => wordKey(word, casing)));
    const left = all.filter(({ word }) => !isAnswered.has(wordKey(word, casing)));
    const similar = left.filter(({ score }) => score >= BULK_SCORE);
    const accepted = args.has('accept-similar') ? similar : [];
    const pattern = addMembers(project, taught.pattern, { chosen, bulk: accepted.map(({ word }) => word), refused: excluded });
    delete project.report;
    const after = view.after(project);
    saveProject(open, around, after.lexicon);
    // Words named one by one teach the program which others take these endings.
    const isChanged = isAnswered.size + accepted.length > 0;
    const now = isChanged ? findCandidates(pattern, after.lexicon, { casing, states: after.states, decisions: project.decisions }) : left;
    const next = isChanged ? now.filter(({ score }) => score >= BULK_SCORE) : [];
    const unsure = now.filter(({ score }) => score < BULK_SCORE);
    return report({ ...taught, pattern }, { similar, accepted, chosen, next, unsure }, after, knownBefore, open.name);
  },
};

function checkChoice(word: string, { pattern }: Taught, excluded: readonly string[], { language: { casing } }: Project): void {
  if (excluded.some((other) => wordKey(other, casing) === wordKey(word, casing))) {
    throw new UsageError(`${word} is named with --also and with --except.`, 'Decide for one of the two.');
  }
  if (formsOf(pattern, word).every((form) => form === null)) {
    throw new UsageError(`None of the forms of ${pattern.example.base} can be made from ${word}.`, `Teach it by itself: spellseed teach <project> ${word} <form> <form>`);
  }
}

interface Candidates {
  similar: PatternCandidate[];
  accepted: PatternCandidate[];
  /** Named one by one by the person. */
  chosen: string[];
  /** Those that look similar now that others have been answered. */
  next: PatternCandidate[];
  /** Those the program is not sure about, likeliest first. */
  unsure: PatternCandidate[];
}

function report(taught: Taught, { similar, accepted, chosen, next, unsure }: Candidates, view: View, knownBefore: number, name: string): Outcome {
  const { pattern, irregular, isNew } = taught;
  const { base } = pattern.example;
  return {
    data: {
      project: name, id: pattern.id, base, isNew,
      forms: pattern.ops.map((op) => ({ ...describeOp(op, base), op })),
      irregular, similar, accepted: [...chosen, ...accepted.map(({ word }) => word)], next, unsure, known: view.coverage.running,
    },
    print(terminal) {
      printLearned(terminal, pattern, irregular);
      terminal.line();
      const hasAnswers = chosen.length + accepted.length > 0;
      if (chosen.length > 0) terminal.text(`Accepted with these forms, as you said: ${harmless(chosen.join(', '))}`);
      if (accepted.length > 0) {
        terminal.heading(`Accepted ${count(accepted.length, 'similar word')} with these forms`);
        printCandidates(terminal, accepted);
      } else if (similar.length > 0 && !hasAnswers) {
        printSimilar(terminal, similar, name, base);
      } else if (!hasAnswers) {
        terminal.line('No other word of the texts clearly behaves like this one.');
      }
      if (hasAnswers && next.length > 0) {
        terminal.line();
        terminal.text(`With these answers, ${count(next.length, 'more word')} ${next.length === 1 ? 'looks' : 'look'} similar enough. To see ${next.length === 1 ? 'it' : 'them'}:`);
        terminal.line(`  spellseed teach ${quoted(name)} ${base}`);
      }
      const isSettled = hasAnswers ? next.length === 0 : similar.length === 0;
      if (isSettled && unsure.length > 0) printUnsure(terminal, unsure, name, base);
      terminal.line();
      terminal.text(knownNow(view, knownBefore));
    },
  };
}

function printSimilar(terminal: Terminal, similar: readonly PatternCandidate[], name: string, base: string): void {
  terminal.heading(`${count(similar.length, 'word')} of the texts ${similar.length === 1 ? 'seems' : 'seem'} to behave like ${harmless(base)}`);
  printCandidates(terminal, similar.slice(0, SHOWN));
  if (similar.length > SHOWN) terminal.line(`  and ${number(similar.length - SHOWN)} more, all of them with --json`);
  terminal.line();
  terminal.text('Forms in brackets occur nowhere in the texts. If these are right, accept them all, and leave out the ones that are not:');
  terminal.line(`  spellseed teach ${quoted(name)} ${base} --accept-similar --except <word>`);
}

function printUnsure(terminal: Terminal, unsure: readonly PatternCandidate[], name: string, base: string): void {
  const shown = rowsToCheck(unsure, UNSURE_SHOWN);
  terminal.line();
  terminal.heading(`${count(unsure.length, 'word')} the program is not sure about${shown.length < unsure.length ? `, here are ${shown.length}` : ''}`);
  printCandidates(terminal, shown);
  terminal.line();
  terminal.text('Forms in brackets occur nowhere in the texts. Say which words take all these forms and which do not. Every answer makes the program surer about the others:');
  terminal.line(`  spellseed teach ${quoted(name)} ${base} --also <word>,<word> --except <word>`);
}

function printLearned(terminal: Terminal, { ops, example: { base } }: Pattern, irregular: readonly string[]): void {
  terminal.heading(`What ${harmless(base)} teaches`);
  terminal.table(ops.map((op) => {
    const { parts, short } = describeOp(op, base);
    return [harmless(parts.filter(({ role }) => role !== 'removed').map(({ text }) => text).join('')), harmless(short)];
  }));
  if (irregular.length > 0) {
    terminal.text(`Kept as words of their own, because they share too little with ${harmless(base)}: ${harmless(irregular.join(', '))}`);
  }
}

function forget(open: OpenProject, base: string, around: Surroundings): Outcome {
  const { project, name } = open;
  const pattern = project.patterns.find(({ example }) => example.base === base);
  if (pattern === undefined) {
    const taught = project.patterns.map(({ example }) => example.base).join(', ');
    throw new UsageError(`Nothing was taught with ${base}.`, taught === '' ? undefined : `Words that were: ${taught}`);
  }
  project.patterns = project.patterns.filter((other) => other !== pattern);
  delete project.report;
  saveProject(open, around, new View(project).lexicon);
  return {
    data: { project: name, forgotten: pattern.id },
    print: (terminal) => terminal.line(`Forgot the endings taught with ${harmless(base)}. Answers about single words are still there.`),
  };
}
