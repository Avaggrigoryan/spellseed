import type { Pattern } from '@spellseed/core';
import { store, type ChangeLabel } from '../../../state/index.ts';
import { patternChange } from './patterns.ts';

/** `patternChange` as one step of work. */
export function changePattern(id: string, pattern: Pattern | null, label: ChangeLabel, right?: readonly string[]): void {
  store.edit(patternChange(store.project.value!, id, pattern, right), label);
}
