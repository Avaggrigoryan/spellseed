import { ENOUGH_TEXT, type Source } from '@spellseed/core';
import { formatPercent, t } from '../../../i18n/index.ts';
import { overview } from '../../../state/index.ts';
import type { Overview } from '../../../worker/overview.ts';
import type { TextFacts } from '../../../worker/text-facts.ts';

/** Keeps the room for the true one: as many digits as most of them have. */
const SOME_SHARE = 0.234;

/** Whether the worker is going to compare them. With one text there is nothing to compare it with, and one that is missing may have the word, too. */
const areComparable = (sources: readonly Source[]) =>
  sources.every(({ text }) => text !== undefined) && sources.filter(({ words }) => words > 0).length > 1;

/** How much text there is, and what more of it would bring. Only what was counted: no promises. */
export function HowMuch({ now, sources, facts }: { now: Overview; sources: readonly Source[]; facts: TextFacts | undefined }) {
  // With the first text, the numbers are still about a project that had none.
  const words = sources.reduce((sum, source) => sum + source.words, 0);
  const isWaiting = now.textWords === 0 && words > 0 && overview.busy.value;
  const { textWords, distinctWords, known } = isWaiting ? { textWords: words, distinctWords: words, known: SOME_SHARE } : now;
  const onlyInOne = facts ? facts.onlyInOneText : areComparable(sources) ? SOME_SHARE : null;
  return (
    <section class="stack how-much" aria-labelledby="how-much" data-hidden={isWaiting || undefined}>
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
