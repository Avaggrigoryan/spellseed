import { useSignal } from '@preact/signals';
import { newSource, type LanguageSettings } from '@spellseed/core';
import { t } from '../../../i18n/index.ts';
import { Button, Dialog, TextArea, TextField } from '../../../ui/index.ts';
import { intake } from './intake.ts';

const LONGEST_TITLE = 60;

/** The first line, when nobody thinks of a title. */
const firstLine = (text: string) => [...text.trim().split('\n')[0]!.trim()].slice(0, LONGEST_TITLE).join('');

export function PasteDialog({ language, text: start, onClose }: { language: LanguageSettings; text: string; onClose: () => void }) {
  const text = useSignal(start);
  const title = useSignal('');
  const error = useSignal<string | undefined>(undefined);
  const user = { lang: language.tag, dir: language.direction };

  const add = (event: Event) => {
    event.preventDefault();
    if (!/\p{L}/u.test(text.value)) {
      error.value = t('texts.pasteEmpty');
      return;
    }
    // Here and not in the worker, which may be busy: what somebody types meanwhile, or a second press, would need an answer, too.
    const source = newSource({ title: title.value.trim() || firstLine(text.value), text: text.value }, language);
    onClose();
    void intake().add([{ source, damaged: 0, looksLikeList: false }]);
  };

  return (
    <Dialog title={t('texts.pasteTitle')} onClose={onClose}>
      <form class="stack" onSubmit={add}>
        <TextArea label={t('texts.pasteText')} value={text.value} onValue={(value) => (text.value = value)} error={error.value} rows={8} user={user} />
        <TextField
          label={t('texts.fieldTitle')}
          hint={t('texts.pasteTitleHint')}
          optional
          value={title.value}
          onValue={(value) => (title.value = value)}
          user={user}
        />
        <div class="dialog-actions">
          <Button type="submit" kind="primary">
            {t('texts.pasteAdd')}
          </Button>
          <Button onClick={onClose}>{t('common.cancel')}</Button>
        </div>
      </form>
    </Dialog>
  );
}
