import { signal, type ReadonlySignal } from '@preact/signals';
import { createContext } from 'preact';

/** Whether the letters are being counted anew. Until then the page shows how it was before the last change. */
export const Counting = createContext<ReadonlySignal<boolean>>(signal(false));
