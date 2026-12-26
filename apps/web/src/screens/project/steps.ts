import { t } from '../../i18n/index.ts';
import { store, type ChangeLabel } from '../../state/index.ts';
import { toast, type ToastAction } from '../../ui/index.ts';

const say = (label: ChangeLabel) => t(label.key, label.values);

/** Takes the last step back and says which one it was. */
export function undo(): void {
  const label = store.undo();
  toast(label ? t('shell.undone', { what: say(label) }) : t('shell.nothingToUndo'));
}

export function redo(): void {
  const label = store.redo();
  toast(label ? t('shell.redone', { what: say(label) }) : t('shell.nothingToRedo'));
}

/** Takes back this one step. A button for that may still be there when other steps lie on top of its own. */
export function undoStep(step: ChangeLabel): void {
  if (store.canUndo.value === step) undo();
  else toast(t('shell.undoLater'));
}

/** Waits for something that a step needs. Null when that is no longer the open project: then there is no step to make. */
export async function forStep<T>(needed: Promise<T>): Promise<T | null> {
  const id = store.summary.value?.id;
  const found = await needed;
  return store.summary.value?.id === id ? found : null;
}

/** For the message about the step that was made just now. It goes when that step has been taken back, and with the project. */
export function offerUndo(): ToastAction {
  const step = store.canUndo.value!;
  return { label: t('common.undo'), run: () => undoStep(step), isPossible: () => store.hasDone(step) };
}
