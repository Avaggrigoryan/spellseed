import type { FormOp } from '../types.ts';
import { applyOp } from '../patterns/index.ts';
import type { LexiconWord, WordKind } from './lexicon.ts';

/**
 * Talori grammar. Most endings follow the last vowel before them: a, o and u ask for the back form,
 * e, i and ö for the front form. Two houses are talano, two rivers hevinö.
 */

export type Harmony = 'back' | 'front';

export interface Ending {
  /** Short English tag, as used in texts.ts: "house.pl.in". */
  tag: string;
  kinds: WordKind[];
  op: FormOp;
  /** Missing when the ending is the same after every vowel. */
  after?: Harmony;
  /** Missing when it does not matter whether the word ends in a vowel. */
  afterVowel?: boolean;
}

const suffix = (add: string): FormOp => ({ pre: { strip: '', add: '' }, suf: { strip: '', add } });
const prefix = (add: string): FormOp => ({ pre: { strip: '', add }, suf: { strip: '', add: '' } });

function harmonic(tag: string, kinds: WordKind[], back: string, front: string, afterVowel?: boolean): Ending[] {
  const common = { tag, kinds, ...(afterVowel !== undefined && { afterVowel }) };
  return [
    { ...common, op: suffix(back), after: 'back' },
    { ...common, op: suffix(front), after: 'front' },
  ];
}

const NOUN: WordKind[] = ['noun'];
const NOMINAL: WordKind[] = ['noun', 'name', 'place'];
const VERB: WordKind[] = ['verb'];

export const ENDINGS: readonly Ending[] = [
  ...harmonic('pl', NOUN, 'no', 'nö'),
  { tag: 'my', kinds: NOUN, op: suffix('mi') },
  { tag: 'in', kinds: ['noun', 'place'], op: suffix('shi') },
  { tag: 'on', kinds: NOUN, op: suffix('ni') },
  ...harmonic('to', NOMINAL, 'ka', 'ke'),
  { tag: 'of', kinds: NOMINAL, op: suffix('n'), afterVowel: true },
  ...harmonic('of', NOMINAL, 'an', 'en', false),
  ...harmonic('with', ['noun', 'name'], 'lu', 'lö'),
  { tag: 'past', kinds: VERB, op: suffix('t') },
  ...harmonic('will', VERB, 'lo', 'lö'),
  ...harmonic('ing', VERB, 'sha', 'she'),
  ...harmonic('let', VERB, 'ma', 'me'),
  ...harmonic('been', VERB, 'tna', 'tnö'),
  { tag: 'not', kinds: VERB, op: prefix('ne') },
  { tag: 'ly', kinds: ['adjective'], op: suffix('li') },
];

/** Tags that can follow each other on one word: my houses, in my houses. */
const STACKS: Record<WordKind, readonly (readonly string[])[]> = {
  noun: [
    ...['pl', 'my', 'in', 'on', 'to', 'of', 'with'].map((tag) => [tag]),
    ...['my', 'in', 'on', 'to', 'of', 'with'].map((tag) => ['pl', tag]),
    ...['in', 'on', 'to', 'of', 'with'].flatMap((tag) => [['my', tag], ['pl', 'my', tag]]),
  ],
  verb: ['past', 'will', 'ing', 'let', 'been', 'not'].flatMap((tag) =>
    tag === 'not' ? [['not']] : [[tag], ['not', tag]],
  ),
  adjective: [['ly']],
  name: [['to'], ['of'], ['with']],
  place: [['in'], ['to'], ['of']],
  small: [],
};

const VOWEL = /[aeiouö]/;

/** The word with one more ending, or null when this kind of word does not take it. */
export function addEnding(text: string, kind: WordKind, tag: string): string | null {
  const lastVowel = [...text.toLowerCase()].reverse().find((letter) => VOWEL.test(letter));
  const harmony: Harmony = lastVowel !== undefined && 'aou'.includes(lastVowel) ? 'back' : 'front';
  const endsInVowel = VOWEL.test(text.at(-1)!);
  const ending = ENDINGS.find(
    (e) =>
      e.tag === tag &&
      e.kinds.includes(kind) &&
      (e.after ?? harmony) === harmony &&
      (e.afterVowel ?? endsInVowel) === endsInVowel,
  );
  return ending ? applyOp(text, ending.op) : null;
}

export function inflect(entry: LexiconWord, tags: readonly string[]): string {
  let text = entry.word;
  for (const tag of tags) {
    const next = tag === 'pl' && entry.plural ? entry.plural : addEnding(text, entry.kind, tag);
    if (next === null) throw new Error(`Talori has no form "${[entry.gloss, ...tags].join('.')}"`);
    text = next;
  }
  return text;
}

/** Every form of a word, the word itself first. */
export function formsOfWord(entry: LexiconWord): string[] {
  return [entry.word, ...STACKS[entry.kind].map((tags) => inflect(entry, tags))];
}
