import type { Lexicon, Suspicion, WordState } from '../types.ts';
import { compareWords } from '../util.ts';

export type QueueOrder = 'useful' | 'suspicious' | 'alphabet';

/**
 * Entry ids still waiting for an answer, best one first. Words put off until later come after all
 * the others, whatever the order.
 *
 * @param known marks entries the dictionary accepts already because a pattern makes them (see
 *   recognition in core/measure). Asking about those would waste the user's time.
 */
export function reviewQueue(
  lexicon: Lexicon,
  suspicions: readonly Suspicion[],
  states: readonly WordState[],
  order: QueueOrder = 'useful',
  known?: ArrayLike<number | boolean>,
): number[] {
  const { entries } = lexicon;
  const count = (id: number): number => entries[id]!.count;
  const score = (id: number): number => suspicions[id]?.score ?? 0;
  const byWord = (a: number, b: number): number => compareWords(entries[a]!.key, entries[b]!.key);
  const compare = {
    // Among equally frequent words the likelier ones come first: a yes adds to what the
    // dictionary covers, a no does not.
    useful: (a: number, b: number) => count(b) - count(a) || score(a) - score(b) || byWord(a, b),
    suspicious: (a: number, b: number) => score(b) - score(a) || count(b) - count(a) || byWord(a, b),
    alphabet: byWord,
  }[order];
  const waiting = (state: WordState): number[] =>
    entries.filter((e) => states[e.id] === state && !known?.[e.id]).map((e) => e.id).sort(compare);
  return [...waiting('open'), ...waiting('later')];
}
