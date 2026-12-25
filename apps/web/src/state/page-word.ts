import { signal } from '@preact/signals';

/**
 * The word somebody is looking at, in the spelling of the word list. "The page" at the side marks it, and turns to a
 * passage where it stands. null when it is not about one word.
 */
export const pageWord = signal<string | null>(null);
