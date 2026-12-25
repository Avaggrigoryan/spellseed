import { useSignal } from '@preact/signals';
import { t, type Key } from '../../i18n/index.ts';
import { Button, TextField, UserText } from '../../ui/index.ts';
import type { DictionaryFacts } from '../../worker/dictionary.ts';
import { addWord, forgetWord, removeWord } from './state.ts';

/** Single words: put one in, take one out, and what became of each. */
export function EditWords({ facts: { notes, language, encoding } }: { facts: DictionaryFacts }) {
  const word = useSignal('');
  const error = useSignal<string | undefined>(undefined);

  const act = (change: (word: string) => void) => {
    const typed = word.value.trim().normalize('NFC');
    error.value = typed === '' ? t('repair.wordMissing') : /\s/.test(typed) ? t('repair.wordSpaces') : undefined;
    if (error.value !== undefined) return;
    change(typed);
    word.value = '';
  };

  return (
    <section class="repair-part">
      <h2>{t('repair.editTitle')}</h2>
      <form
        class="stack repair-edit"
        onSubmit={(event) => {
          event.preventDefault();
          act(addWord);
        }}
      >
        <TextField
          label={t('repair.wordLabel')}
          hint={t('repair.wordHint')}
          error={error.value}
          value={word.value}
          onValue={(value) => {
            word.value = value;
            error.value = undefined;
          }}
          user={{ lang: language.tag, dir: language.direction }}
        />
        <div class="row">
          <Button type="submit">{t('repair.addWord')}</Button>
          <Button onClick={() => act(removeWord)}>{t('repair.removeWord')}</Button>
        </div>
      </form>
      <div role="status" class="stack">
        {notes.length > 0 && (
          <>
            <h3>{t('repair.yourWords', { count: notes.length })}</h3>
            <ul class="ruled repair-words">
              {notes.map(({ word: changed, code }) => (
                <li key={changed}>
                  <span class="repair-word">
                    <UserText language={language}>{changed}</UserText>{' '}
                    <span class="soft">{t(`repair.note_${code.replaceAll('-', '_')}` as Key, { encoding })}</span>
                  </span>
                  <Button kind="quiet" label={t('repair.takeBackLabel', { what: changed })} onClick={() => forgetWord(changed)}>
                    {t('repair.takeBack')}
                  </Button>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </section>
  );
}
