import { signal, type ReadonlySignal } from '@preact/signals';
import type { Project } from '@spellseed/core';
import { createContext } from 'preact';

/** Whether the letters are being counted anew. Until then the page shows how it was before the last change. */
export const Counting = createContext<ReadonlySignal<boolean>>(signal(false));

const spelling = ({ language, clean }: Project) => JSON.stringify([{ ...language, knownLetters: undefined }, clean]);

/** Whether a setting has changed since then with which the same words may be written in another way. */
export const isRespelled = (then: Project, now: Project): boolean => spelling(then) !== spelling(now);
