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
  /** What went into the project while somebody was still writing. */
  const kept = useRef<string | null>(null);

  /** Puts it into the project. The field goes on showing it as it was typed, because the person may go on writing. */
  const keep = () => {
    const next = typed.value;
    if (next === null || next === value || next === kept.current) return;
    // Another window may have taken over the project.
    if (!store.project.value) return;
    kept.current = next;
    commit(next);
  };
  const leave = () => {
    keep();
    typed.value = null;
    kept.current = null;
  };

  const now = useRef({ keep, leave });
  now.current = { keep, leave };
  // Somebody may go to another screen, close the page or take up another app with the caret still in the field. Most
  // browsers do not count that as leaving it.
  useLayoutEffect(() => {
    const hide = () => document.hidden && now.current.keep();
    const close = (event: BeforeUnloadEvent) => {
      now.current.keep();
      if (store.wouldLose.value) askBeforeClosing(event);
    };
    addEventListener('beforeunload', close);
    document.addEventListener('visibilitychange', hide);
    return () => {
      removeEventListener('beforeunload', close);
      document.removeEventListener('visibilitychange', hide);
      // Now, and not after the next picture on the screen: by then the project is closed.
      now.current.leave();
    };
  }, []);

  return {
    value: typed.value ?? value,
    onValue: (next: string) => void (typed.value = next),
    /** Comes also when only the window is left. Then the caret is still in the field. */
    onBlur: (event?: Event) => (event && event.currentTarget === document.activeElement ? keep() : leave()),
  };
}
