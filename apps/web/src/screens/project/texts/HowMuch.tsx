import { ENOUGH_TEXT } from '@spellseed/core';
import { formatPercent, t } from '../../../i18n/index.ts';
import type { Overview } from '../../../worker/overview.ts';
import type { TextFacts } from '../../../worker/text-facts.ts';

/** Keeps the room for the true one: as many digits as most of them have. */
const SOME_SHARE = 0.234;

/** How much text there is, and what more of it would bring. Only what was counted: no promises. */
export function HowMuch({ now, texts, facts }: { now: Overview; texts: number; facts: TextFacts | undefined }) {
  const { textWords, distinctWords, known } = now;
  // With one text there is nothing to compare it with.
  const onlyInOne = facts ? facts.onlyInOneText : texts > 1 ? SOME_SHARE : null;
  return (
    <section class="stack how-much" aria-labelledby="how-much">
      <h2 id="how-much" class="how-much-count">
        {t('texts.total', { count: textWords, distinct: distinctWords })}
      </h2>
      {textWords > 0 && <p class="reading">{t('texts.knownShare', { share: formatPercent(known, 1) })}</p>}
      {textWords < ENOUGH_TEXT ? (
        <p class="reading">{t('texts.untilMeasure', { count: ENOUGH_TEXT - textWords, enough: ENOUGH_TEXT })}</p>
      ) : (
        onlyInOne !== null && (
          <p class="reading" data-hidden={!facts || undefined}>
            {t('texts.stillNew', { share: formatPercent(onlyInOne, 1) })}
          </p>
        )
      )}
    </section>
  );
}
