import { computed, useSignal } from '@preact/signals';
import { chooseLanguage, formatPercent, languages, locale, PSEUDO, t, translated } from '../i18n/index.ts';
import { Icon } from './Icon.tsx';
import { toast } from './Toasts.tsx';
import './language-menu.css';

const labelOf = ({ tag, name, draft }: (typeof languages)[number]): string => {
  const share = translated[tag] ?? 1;
  // Most of the page in English would be a surprise, so that comes before the word "draft".
  if (share < 1) return t('common.partLanguage', { language: name, share: formatPercent(share) });
  return draft ? t('common.draftLanguage', { language: name }) : name;
};

/** Worked out once for each language: the message that something went wrong has this menu too. */
const named = computed(() => languages.map((language) => ({ tag: language.tag, name: language.name, label: labelOf(language) })));

/** Chooses the language of the interface. `pseudo` adds the made-up language that shows untranslated text. */
export function LanguageMenu({ pseudo = false }: { pseudo?: boolean }) {
  const busy = useSignal(false);
  const change = async (tag: string) => {
    busy.value = true;
    try {
      await chooseLanguage(tag);
    } catch {
      toast(t('common.languageFailed'));
    }
    busy.value = false;
  };
  const offered = [...named.value];
  if (pseudo || locale.value === PSEUDO) offered.push({ tag: PSEUDO, name: 'Pseudo', label: 'Pseudo' });

  // The real select lies invisibly on top: it is as wide as its longest entry, and there is no room for that.
  return (
    <div class="language-menu">
      <span aria-hidden="true" lang={locale.value}>
        {offered.find(({ tag }) => tag === locale.value)?.name}
      </span>
      <Icon name="chevron" />
      <select
        aria-label={t('common.interfaceLanguage')}
        value={locale.value}
        disabled={busy.value}
        onChange={(event) => void change(event.currentTarget.value)}
      >
        {offered.map(({ tag, label }) => (
          <option key={tag} value={tag} lang={tag}>
            {label}
          </option>
        ))}
      </select>
    </div>
  );
}
