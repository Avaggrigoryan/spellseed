import type { Pattern } from '@spellseed/core';
import { store, type ChangeLabel } from '../../../state/index.ts';
import { asWritten, forgetting } from '../words/answers.ts';

/** Puts a pattern in the place of the one with its id, or behind the others. Null takes it away. */
export function changePattern(id: string, pattern: Pattern | null, label: ChangeLabel): void {
  const project = store.project.value!;
  const place = project.patterns.findIndex((other) => other.id === id);
  const patterns = pattern
    ? place < 0
      ? [...project.patterns, pattern]
      : project.patterns.map((other, index) => (index === place ? pattern : other))
    : project.patterns.filter((other) => other.id !== id);
  // Somebody who writes a form down says that it is right, whatever was said about it before.
  const { base = '', forms = [] } = pattern?.example ?? {};
  const refused = [base, ...forms].filter((word) => project.decisions.get(word)?.verdict === 'no');
  store.edit({ set: { patterns }, decisions: forgetting(project, refused.map((word) => asWritten(project, word))) }, label);
}
