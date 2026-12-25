import { useSignal } from '@preact/signals';
import type { LanguageSettings } from '@spellseed/core';
import { t } from '../../../i18n/index.ts';
import { worker } from '../../../state/index.ts';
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

  const add = async (event: Event) => {
    event.preventDefault();
    if (!/\p{L}/u.test(text.value)) {
      error.value = t('texts.pasteEmpty');
      return;
    }
    // The one of this project. Another one may be open when the text has been read.
    const here = intake();
    const source = await worker.call('pastedText', { title: title.value.trim() || firstLine(text.value), text: text.value });
    onClose();
    await here.add([{ source, damaged: 0, looksLikeList: false }]);
  };

  return (
    <Dialog title={t('texts.pasteTitle')} onClose={onClose}>
      <form class="stack" onSubmit={(event) => void add(event)}>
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
