import { ENOUGH_TEXT } from '@spellseed/core';
import { formatPercent, t } from '../../../i18n/index.ts';
import { overview } from '../../../state/index.ts';
import type { TextFacts } from '../../../worker/text-facts.ts';

/** How much text there is, and what more of it would bring. Only what was counted: no promises. */
export function HowMuch({ facts }: { facts: TextFacts | undefined }) {
  const now = overview.value.value;
  if (!now) return null;
  const { textWords, distinctWords, known } = now;
  const onlyInOne = facts?.onlyInOneText;
  return (
    <section class="stack how-much" aria-labelledby="how-much">
      <h2 id="how-much" class="how-much-count">
        {t('texts.total', { count: textWords, distinct: distinctWords })}
      </h2>
      {textWords > 0 && <p class="reading">{t('texts.knownShare', { share: formatPercent(known, 1) })}</p>}
      {textWords < ENOUGH_TEXT ? (
        <p class="reading">{t('texts.untilMeasure', { count: ENOUGH_TEXT - textWords, enough: ENOUGH_TEXT })}</p>
      ) : (
        onlyInOne != null && <p class="reading">{t('texts.stillNew', { share: formatPercent(onlyInOne, 1) })}</p>
      )}
    </section>
  );
}
