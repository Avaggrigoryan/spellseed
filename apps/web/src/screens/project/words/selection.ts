import type { Project } from '@spellseed/core';
import type { FoundWord, RowQuery, WordRow, WordRows } from '../../../worker/word-rows.ts';

/** The list in sight, with the question it answers and the project it was counted for. */
export type Found = WordRows & { asked: RowQuery; about: Project };

/** Every word that was asked for is ticked, or none, but for those that somebody ticked or unticked by hand. */
export interface Selection {
  /** The question of the list in which that was done. In the list of another question nothing is ticked. */
  asked?: RowQuery;
  all: boolean;
  /** These stay as they were left, whatever has become of the word since then. */
  byHand: ReadonlyMap<string, { row: WordRow; isTicked: boolean }>;
}

export const NOTHING: Selection = { all: false, byHand: new Map() };

/** Every word that is asked for in this list. */
export const everythingIn = ({ asked }: Found): Selection => ({ asked, all: true, byHand: new Map() });

/** The words about which the worker has to say what has become of them, because their rows can be out of sight. */
export const chosenIn = ({ byHand }: Selection): string[] => [...byHand.keys()];

/** What is ticked in the list in sight. `now` is the project that its rows are shown for. */
export function selectionIn(found: Found, selection: Selection, now: Project = found.about) {
  const { asked, about, fitting, chosen } = found;
  const isOfThisList = selection.asked?.search === asked.search && selection.asked.standing === asked.standing;
  const { all, byHand } = isOfThisList ? selection : NOTHING;
  // Not when an answer has put the word elsewhere: "all" are the others.
  const isTicked = (row: WordRow) => byHand.get(row.word)?.isTicked ?? (all && fits(asked, row, now));

  // A list that was put together anew can lack some. The buttons must not change words that nobody sees there.
  const here = [...byHand.values()].filter(({ row }) => chosen.get(row.word) !== 'missing');
  const ticked = here.filter((each) => each.isTicked).map(({ row }) => row);
  // Whether it is one of the `fitting` words. The worker has yet to say so for a row, in this list, that was ticked a moment ago.
  const wasCounted = (row: WordRow) => (chosen.has(row.word) ? chosen.get(row.word) === 'fits' : fits(asked, row, about));
  const others = all ? fitting - here.filter(({ row }) => wasCounted(row)).length : 0;
  return {
    all, isTicked,
    count: others + ticked.length,
    /** Whether nothing that was asked for is left to tick. */
    isEverything: others + ticked.filter(wasCounted).length === fitting,
    toggle: (row: WordRow): Selection => ({ asked, all, byHand: new Map(byHand).set(row.word, { row, isTicked: !isTicked(row) }) }),
    /** The ticked words. Only the worker knows all that were asked for. */
    words: (allFound: readonly FoundWord[] = []): FoundWord[] => [...allFound.filter(({ word }) => !byHand.has(word)), ...ticked],
  };
}

const fits = ({ standing }: RowQuery, row: WordRow, project: Project): boolean =>
  !isGone(row, project) && (standing === 'all' || row.standing === standing);

/** Whether a row is only left of a decision that was taken back. A no to a name is one to its small letters, which have a row of their own. */
export function isGone({ word, apart }: WordRow, { decisions }: Project): boolean {
  const verdict = decisions.get(word)?.verdict;
  return apart === 'name' ? verdict !== 'yes' : apart === 'word' && verdict === undefined;
}
