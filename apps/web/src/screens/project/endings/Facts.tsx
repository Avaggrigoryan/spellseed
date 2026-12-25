import type { Pattern } from '@spellseed/core';
import { t } from '../../../i18n/index.ts';
import type { PatternFacts } from '../../../worker/endings.ts';

/** What a pattern does for the dictionary, counted and not guessed. */
export function Facts({ pattern, facts }: { pattern: Pattern; facts: PatternFacts | undefined }) {
  if (!pattern.enabled) return <p>{t('endings.off')}</p>;
  if (!facts) return null;
  const { words, unseen, forms, inTexts, explains } = facts;
  const fresh = forms - inTexts;
  return (
    <p class="reading">
      {t('endings.words', { count: words })}{' '}
      {fresh > 0 ? t('endings.makes', { forms, count: fresh }) : t('endings.makesSeen', { forms })}{' '}
      {explains > 0 && t('endings.explains', { count: explains })} {unseen > 0 && t('endings.unseen', { count: unseen })}
    </p>
  );
}
