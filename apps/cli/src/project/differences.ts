import type { Decision, Difference, DifferenceChoice, MemberAnswer, Project } from '@spellseed/core';
import { count } from '../terminal.ts';

/** What merged copies of a project disagree about, for people who settle it in a terminal. */

/** The two sides in the order people read them: what was here first, then what the other copy brought. */
export function sidesInOrder(difference: Extract<Difference, { sides: unknown }>): [0 | 1, 0 | 1] {
  const [first, second] = difference.sides;
  return first.from !== undefined && second.from === undefined ? [1, 0] : [0, 1];
}

/** The choice behind the letter that people type. */
export function choiceOf(difference: Difference, letter: 'a' | 'b' | 'keep'): DifferenceChoice {
  if (letter === 'keep') return 'both';
  const place = letter === 'a' ? 0 : 1;
  return 'sides' in difference ? sidesInOrder(difference)[place] : place;
}

/** False when nothing tells which copy the answers are from. */
export const hasOrigins = (difference: Difference): boolean => 'sides' in difference && difference.sides[0].from !== difference.sides[1].from;

const inQuotes = (value: unknown): string => (value === undefined ? 'nothing' : JSON.stringify(value));

function decisionInWords({ verdict, fix, noSuggest, by, at }: Decision): string {
  const answer = verdict === 'yes' && noSuggest ? 'yes, but never suggest it' : fix === undefined ? verdict : `${verdict}, it should be ${fix}`;
  const who = [by, at].filter((part) => part !== undefined).join(', ');
  return who === '' ? answer : `${answer} (${who})`;
}

const memberInWords = ({ verdict, forms }: MemberAnswer): string => (verdict === 'yes' ? `yes: ${forms.join(', ')}` : 'no');

/** Where people find a setting: "info.title" is in spellseed.json, "patterns/plural.name" in patterns/plural.json. */
function placeOf(path: string, { patterns, sources }: Project): string {
  const pattern = patterns.find(({ id }) => path.startsWith(`patterns/${id}.`));
  if (pattern !== undefined) return `"${path.slice(`patterns/${pattern.id}.`.length)}" of the endings taught with ${pattern.example.base}`;
  const source = sources.find(({ id }) => path.startsWith(`sources/${id}.`));
  if (source !== undefined) return `"${path.slice(`sources/${source.id}.`.length)}" of the text ${source.title}`;
  return `"${path}" in spellseed.json`;
}

function textInWords({ sources }: Project, id: string): string {
  const source = sources.find((one) => one.id === id);
  return source === undefined ? id : `${source.title} (${id}, ${count(source.words, 'word')})`;
}

export interface Question {
  question: string;
  a: string;
  b: string;
  keep: string;
}

/** One difference as a question with its possible answers. */
export function asQuestion(difference: Difference, project: Project): Question {
  if (difference.kind === 'source') {
    const { id, renamed } = difference;
    return {
      question: 'Two different texts had the same name. If one is an older version of the other, keep the better one, otherwise its words count twice.',
      a: `only ${textInWords(project, id)}`, b: `only ${textInWords(project, renamed)}`, keep: 'both texts',
    };
  }
  const answers = (inWords: (answer: never) => string): Pick<Question, 'a' | 'b'> => {
    const [a, b] = sidesInOrder(difference).map((side) => {
      const { answer, from } = difference.sides[side] as { answer?: unknown; from?: string };
      const text = inWords(answer as never);
      return from === undefined ? text : `${text}, from ${from}`;
    }) as [string, string];
    return { a, b };
  };
  switch (difference.kind) {
    case 'word':
      return { question: `Does ${difference.word} belong into the dictionary?`, ...answers(decisionInWords), keep: 'put it off, and do not ask again' };
    case 'member': {
      const base = project.patterns.find(({ id }) => id === difference.pattern)?.example.base ?? difference.pattern;
      return { question: `Does ${difference.word} take the endings taught with ${base}?`, ...answers(memberInWords), keep: 'say nothing about it, and do not ask again' };
    }
    case 'setting':
      return { question: `What should stand in ${placeOf(difference.path, project)}?`, ...answers(inQuotes), keep: 'what is there now' };
  }
}
