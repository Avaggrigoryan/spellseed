import { useSignal } from '@preact/signals';
import { locale, t } from '../../i18n/index.ts';
import { Button, Combobox, Dialog, type ComboboxOption } from '../../ui/index.ts';
import type { DictionaryFacts } from '../../worker/dictionary.ts';
import { searchLanguages, useLanguages } from '../new/languages.ts';
import { tag } from './state.ts';

/** How large the dictionary is and which language it is taken for. */
export function Facts({ facts: { entries, rules, encoding, language } }: { facts: DictionaryFacts }) {
  const isChoosing = useSignal(false);
  const name = languageName(language.tag);
  return (
    <>
      <ul class="repair-facts soft">
        <li>{t('repair.entries', { count: entries })}</li>
        <li>{t('repair.rules', { count: rules })}</li>
        <li translate={false}>{encoding}</li>
        <li>{name ? t('repair.language', { language: name }) : t('repair.languageUnknown')}</li>
        <li>
          <Button kind="quiet" onClick={() => (isChoosing.value = true)}>
            {t('repair.changeLanguage')}
          </Button>
        </li>
      </ul>
      {isChoosing.value && <LanguageDialog onClose={() => (isChoosing.value = false)} />}
    </>
  );
}

function languageName(code: string): string | undefined {
  if (code.startsWith('und')) return undefined;
  return new Intl.DisplayNames([locale.value], { type: 'language' }).of(code);
}

function LanguageDialog({ onClose }: { onClose: () => void }) {
  const query = useSignal('');
  const languages = useLanguages(locale.value);
  const found = searchLanguages(languages ?? [], query.value);
  const options = found.map(({ tag: code, name }): ComboboxOption => ({ id: code, label: name, note: <code>{code}</code> }));
  return (
    <Dialog title={t('repair.changeLanguage')} onClose={onClose}>
      <div class="stack repair-language">
        <Combobox
          label={t('repair.languageLabel')}
          hint={t('repair.languageHint')}
          value={query.value}
          onValue={(value) => (query.value = value)}
          options={options}
          onChoose={(code) => {
            tag.value = code;
            onClose();
          }}
          status={!languages ? t('common.loading') : found.length > 0 ? t('new.results', { count: found.length }) : t('new.noResults')}
        />
      </div>
    </Dialog>
  );
}
