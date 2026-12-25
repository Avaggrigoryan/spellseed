import { useSignal } from '@preact/signals';
import { useEffect, useRef } from 'preact/hooks';

/**
 * A text field that puts its value into the project when it is left, as one step, and not with every letter.
 * In between undo and redo show in it, too.
 */
export function useTyped(value: string, commit: (value: string) => void) {
  const typed = useSignal<string | null>(null);
  const leave = () => {
    const next = typed.value;
    typed.value = null;
    if (next !== null && next !== value) commit(next);
  };
  // Somebody may go to another place with the caret still in the field.
  const last = useRef(leave);
  last.current = leave;
  useEffect(() => () => last.current(), []);
  return { value: typed.value ?? value, onValue: (next: string) => void (typed.value = next), onBlur: leave };
}
