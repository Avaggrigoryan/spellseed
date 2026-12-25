import { useSignal } from '@preact/signals';
import { useState } from 'preact/hooks';
import { t, tx } from '../../../i18n/index.ts';
import { Button, Dialog, TextField } from '../../../ui/index.ts';
import { reviewer, setReviewer } from './reviewer.ts';

/** Whose answers these are, for people who work on a dictionary together. */
export function YourName() {
  const [open, setOpen] = useState(false);
  const name = reviewer.value;
  return (
    <p class="your-name">
      {name ? tx('words.nameSet', { name: <strong translate={false}><bdi>{name}</bdi></strong> }) : t('words.nameNone')}{' '}
      <Button kind="quiet" onClick={() => setOpen(true)}>{t(name ? 'words.nameChange' : 'words.nameAdd')}</Button>
      {open && <NameDialog onClose={() => setOpen(false)} />}
    </p>
  );
}

function NameDialog({ onClose }: { onClose: () => void }) {
  const name = useSignal(reviewer.value);
  const isEmpty = name.value.trim() === '';
  return (
    <Dialog title={t('words.nameTitle')} onClose={onClose}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          setReviewer(name.value);
          onClose();
        }}
      >
        <TextField label={t('words.nameLabel')} hint={t('words.nameHint')} optional maxLength={80} autocomplete="name" value={name.value} onValue={(value) => (name.value = value)} />
        <div class="dialog-actions">
          <Button kind="primary" type="submit">{t(isEmpty ? 'words.nameRemove' : 'words.nameSave')}</Button>
          <Button kind="quiet" onClick={onClose}>{t('common.cancel')}</Button>
        </div>
      </form>
    </Dialog>
  );
}
