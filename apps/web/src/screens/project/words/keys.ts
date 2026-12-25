import { signal } from '@preact/signals';
import { useLayoutEffect, useRef } from 'preact/hooks';

const STORAGE_KEY = 'spellseed.wordKeys';

function stored(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) !== 'off';
  } catch {
    return true;
  }
}

/** Whether single letters answer. People who speak to their computer or hit keys by accident need them off. */
export const keysOn = signal(stored());

export function setKeysOn(on: boolean): void {
  keysOn.value = on;
  try {
    localStorage.setItem(STORAGE_KEY, on ? 'on' : 'off');
  } catch {
    // Storage is switched off: the choice lasts until the page is closed.
  }
}

/** Places where letters and arrows have a meaning of their own. */
const TAKES_KEYS = 'input:not([type=checkbox]), textarea, select, [contenteditable], [role=menu], [role=grid]';

/**
 * The letter on the key, whatever the keyboard writes with it: people who type Cyrillic or Arabic all day press
 * the key that says Y without changing their keyboard first. The same for digits, which French keyboards have on shift.
 */
export function keyName({ key, code }: Pick<KeyboardEvent, 'key' | 'code'>): string {
  const digit = /^(?:Digit|Numpad)(\d)$/.exec(code)?.[1];
  if (digit) return digit;
  const letter = /^Key([A-Z])$/.exec(code)?.[1];
  return key.length === 1 && key > '\u007f' && letter ? letter.toLowerCase() : key.length === 1 ? key.toLowerCase() : key;
}

/** Runs an action for a single key, unless somebody is typing, answering a dialog, or has switched the keys off. */
export function useKeys(actions: Record<string, () => void>): void {
  const latest = useRef(actions);
  latest.current = actions;
  // Before the screen is painted: whoever sees the question can answer it.
  useLayoutEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!keysOn.value || event.repeat || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
      if ((event.target instanceof Element && event.target.closest(TAKES_KEYS)) || document.querySelector('dialog[open]')) return;
      const action = latest.current[keyName(event)];
      if (!action) return;
      event.preventDefault();
      action();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);
}
