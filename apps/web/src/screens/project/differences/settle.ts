import { settleDifferences, type Difference, type DifferenceChoice } from '@spellseed/core';
import { changeBetween } from '../../../state/change.ts';
import { store, type ChangeLabel } from '../../../state/index.ts';
import { reviewer, signature } from '../words/reviewer.ts';

export type Choices = readonly (readonly [Difference, DifferenceChoice])[];

/** Settles these as one step. Who has given a name here signs; otherwise the answers keep the names they came with. */
export function settle(choices: Choices, label: ChangeLabel): void {
  const project = store.project.value!;
  store.edit(changeBetween(project, settleDifferences(project, choices, reviewer.value ? signature() : undefined)), label);
}

/** The two sides in the order people read them: what was here first, then what the file brought. */
export function sidesInOrder(difference: Extract<Difference, { sides: unknown }>): (0 | 1)[] {
  const [first, second] = difference.sides;
  return first.from !== undefined && second.from === undefined ? [1, 0] : [0, 1];
}

/** One side of a merge, and its answer to every difference it has one for. `from` is undefined for this project. */
export interface Origin {
  from: string | undefined;
  choices: (readonly [Difference, 0 | 1])[];
}

/** Whose answers could be taken all at once. */
export function originsOf(open: readonly Difference[]): Origin[] {
  const origins = new Map<string | undefined, Origin>();
  for (const difference of open) {
    if (!('sides' in difference)) continue;
    const [first, second] = difference.sides;
    // When both have the same name it says nothing about who is meant.
    if (first.from === second.from) continue;
    for (const side of sidesInOrder(difference)) {
      const { from } = difference.sides[side];
      const origin = origins.get(from) ?? { from, choices: [] };
      origin.choices.push([difference, side]);
      origins.set(from, origin);
    }
  }
  return [...origins.values()].sort((a, b) => Number(a.from !== undefined) - Number(b.from !== undefined));
}
