import { t } from '../../i18n/index.ts';
import { store, type ChangeLabel } from '../../state/index.ts';
import { toast } from '../../ui/index.ts';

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
