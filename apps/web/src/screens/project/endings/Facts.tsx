import type { Pattern } from '@spellseed/core';
import { t } from '../../../i18n/index.ts';
import type { PatternFacts } from '../../../worker/endings.ts';

type Counts = Pick<PatternFacts, 'words' | 'unseen' | 'forms' | 'inTexts' | 'explains'>;

/** With these, everything is said that can be said, and the numbers are as long as in a large project. */
const MOST: Counts = { words: 1000, unseen: 1000, forms: 10_000, inTexts: 5000, explains: 1000 };

/** What a pattern does for the dictionary, counted and not guessed. */
export function Facts({ pattern, facts }: { pattern: Pattern; facts: PatternFacts | undefined }) {
  return (
    <div class="reading turns">
      {pattern.enabled ? facts && <Counted {...facts} /> : <p>{t('endings.off')}</p>}
      {/* Keeps the room for the longest text. Below are the words to look at, and they stay in place when the numbers change. */}
      <Counted {...MOST} hidden />
    </div>
  );
}

function Counted({ words, unseen, forms, inTexts, explains, hidden }: Counts & { hidden?: boolean }) {
  const fresh = forms - inTexts;
  return (
    <p data-hidden={hidden}>
      {t('endings.words', { count: words })}{' '}
      {fresh > 0 ? t('endings.makes', { forms, count: fresh }) : t('endings.makesSeen', { forms })}{' '}
      {explains > 0 && t('endings.explains', { count: explains })} {unseen > 0 && t('endings.unseen', { count: unseen })}
    </p>
  );
}
