import { useSignal } from '@preact/signals';
import type { EncodingPreview, LanguageSettings } from '@spellseed/core';
import type { ComponentChildren } from 'preact';
import { t } from '../../../i18n/index.ts';
import { Button, Checkbox, UserText } from '../../../ui/index.ts';

interface Props {
  title: ComponentChildren;
  language: LanguageSettings;
  previews: EncodingPreview[];
  /** How many more files wait for the same question. */
  others: number;
  onChoose: (encoding: string, forAll: boolean) => void;
  onNone: () => void;
}

/**
 * An old file does not say which letters its bytes stand for. Only somebody who reads the language can tell, so all
 * readings are shown as samples and the names of the encodings stay in the background.
 */
export function EncodingChoice({ title, language, previews, others, onChoose, onNone }: Props) {
  const forAll = useSignal(others > 0);
  return (
    <section class="stack encoding" aria-label={t('texts.encodingTitle')}>
      <h2 class="encoding-title">{title}</h2>
      <p class="reading">{t('texts.encodingBody')}</p>
      <ul class="encoding-samples">
        {previews.map(({ encoding, text }) => (
          <li key={encoding}>
            <button
              type="button"
              class="encoding-sample"
              onClick={({ detail }) => {
                // The second half of a double click would answer for the next file, which is in the same place by then.
                if (detail < 2) onChoose(encoding, forAll.value && others > 0);
              }}
            >
              <UserText language={language} block>
                {text}
              </UserText>
              <span class="soft small encoding-name" translate={false}>
                {encoding}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {others > 0 && (
        <Checkbox label={t('texts.encodingAll', { count: others })} checked={forAll.value} onChecked={(checked) => (forAll.value = checked)} />
      )}
      <div>
        <Button kind="quiet" onClick={onNone}>
          {t('texts.encodingNone')}
        </Button>
        <p class="soft small reading">{t('texts.encodingNoneHint')}</p>
      </div>
    </section>
  );
}
