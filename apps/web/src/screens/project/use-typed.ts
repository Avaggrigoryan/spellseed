import { useSignal } from '@preact/signals';
import { useLayoutEffect, useRef } from 'preact/hooks';
import { store } from '../../state/index.ts';
import { askBeforeClosing } from '../../ui/index.ts';

/**
 * A field that puts its value into the project when it is left, as one step, and not with every letter.
 * In between undo and redo show in it, too.
 */
export function useTyped(value: string, commit: (value: string) => void) {
  const typed = useSignal<string | null>(null);
  const leave = () => {
    const next = typed.value;
    typed.value = null;
    if (next !== null && next !== value) commit(next);
  };
  const last = useRef(leave);
  last.current = leave;
  // Somebody may go to another screen, close the page or take up another app with the caret still in the field. Most
  // browsers do not count that as leaving it.
  useLayoutEffect(() => {
    const keep = () => last.current();
    const hide = () => document.hidden && keep();
    const close = (event: BeforeUnloadEvent) => {
      keep();
      if (store.wouldLose.value) askBeforeClosing(event);
    };
    addEventListener('beforeunload', close);
    document.addEventListener('visibilitychange', hide);
    return () => {
      removeEventListener('beforeunload', close);
      document.removeEventListener('visibilitychange', hide);
      // Now, and not after the next picture on the screen: by then the project is closed.
      keep();
    };
  }, []);
  return { value: typed.value ?? value, onValue: (next: string) => void (typed.value = next), onBlur: leave };
}
