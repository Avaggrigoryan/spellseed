import { signal } from '@preact/signals';
import type { Signature } from './answers.ts';

const STORAGE_KEY = 'spellseed.reviewer';

function stored(): string {
  try {
    return localStorage.getItem(STORAGE_KEY) ?? '';
  } catch {
    return '';
  }
}

/** The name that goes with each answer, "" for none. Belongs to the person at this browser, not to the project. */
export const reviewer = signal(stored());

export function setReviewer(name: string): void {
  reviewer.value = name.replace(/\s+/g, ' ').trim();
  try {
    if (reviewer.value) localStorage.setItem(STORAGE_KEY, reviewer.value);
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Storage is switched off: the name lasts until the page is closed.
  }
}

/** Without a name there is no date either: nothing about a person is kept that was not asked for. */
export function signature(now = new Date()): Signature {
  if (!reviewer.value) return {};
  const two = (part: number) => String(part).padStart(2, '0');
  return { by: reviewer.value, at: `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}` };
}
