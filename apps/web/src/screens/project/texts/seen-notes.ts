import { signal } from '@preact/signals';
import type { SourceNote } from '@spellseed/core';

const STORAGE_KEY = 'spellseed.seenNotes';

function stored(): string[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]');
    return Array.isArray(value) ? value.map(String) : [];
  } catch {
    return [];
  }
}

/** Notes somebody has read and is fine with. Belongs to this browser and not to the project: others may see it otherwise. */
const seen = signal<ReadonlySet<string>>(new Set(stored()));

// The id of a text comes from the text itself, so another text never inherits this.
const keyOf = ({ source, kind, looksLike }: SourceNote) => [source, kind, looksLike ?? ''].join(' ');

export const isSeen = (note: SourceNote) => seen.value.has(keyOf(note));

export function setSeen(notes: readonly SourceNote[], value: boolean): void {
  const next = new Set(seen.value);
  for (const note of notes) {
    if (value) next.add(keyOf(note));
    else next.delete(keyOf(note));
  }
  seen.value = next;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify([...next]));
  } catch {
    // Storage is switched off: it holds until the page is closed.
  }
}
