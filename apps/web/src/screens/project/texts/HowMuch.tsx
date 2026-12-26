import { ENOUGH_TEXT, type Source } from '@spellseed/core';
import { formatPercent, t } from '../../../i18n/index.ts';
import { overview } from '../../../state/index.ts';
import type { Overview } from '../../../worker/overview.ts';
import type { TextFacts } from '../../../worker/text-facts.ts';

/** As long as numbers get in these lines, with the longest of the plurals in every language. */
const LONG_SHARE = 0.234;
const LONG_REST = 4303;

/** Whether the worker is going to compare them. With one text there is nothing to compare it with, and one that is missing may have the word, too. */
const areComparable = (sources: readonly Source[]) =>
  sources.every(({ text }) => text !== undefined) && sources.filter(({ words }) => words > 0).length > 1;

/** How much text there is, and what more of it would bring. Only what was counted: no promises. */
export function HowMuch({ now, sources, facts }: { now: Overview; sources: readonly Source[]; facts: TextFacts | undefined }) {
  // The texts are below, and what is counted comes late. Which lines there will be shows at once, though.
  const words = overview.busy.value ? sources.reduce((sum, source) => sum + (facts?.words[source.id] ?? source.words), 0) : now.textWords;
  const { textWords, distinctWords, known } = now;
  const total = (distinct: number, count: number) => t('texts.total', { count, distinct });
  const knownShare = (share: number) => t('texts.knownShare', { share: formatPercent(share, 1) });
  const untilMeasure = (count: number) => t('texts.untilMeasure', { count, enough: ENOUGH_TEXT });
  const stillNew = (share: number) => t('texts.stillNew', { share: formatPercent(share, 1) });
  const onlyInOne = facts?.onlyInOneText ?? null;
  return (
    // With the first text, the numbers are still about a project that had none.
    <section class="stack how-much" aria-labelledby="how-much" data-hidden={(textWords === 0 && words > 0) || undefined}>
      <h2 id="how-much" class="how-much-count turns">
        <span>{total(distinctWords, textWords)}</span>
        <span data-hidden>{total(words, words)}</span>
      </h2>
      {words > 0 && <Line longest={knownShare(LONG_SHARE)}>{knownShare(known)}</Line>}
      {words < ENOUGH_TEXT ? (
        <Line longest={untilMeasure(LONG_REST)}>{textWords < ENOUGH_TEXT ? untilMeasure(ENOUGH_TEXT - textWords) : null}</Line>
      ) : (
        areComparable(sources) && <Line longest={stillNew(LONG_SHARE)}>{onlyInOne === null ? null : stillNew(onlyInOne)}</Line>
      )}
    </section>
  );
}

/** Takes the room of the longest one from the beginning, so that the true one, which is null at first, moves nothing. */
function Line({ longest, children }: { longest: string; children: string | null }) {
  return (
    <p class="reading turns">
      <span data-hidden={children === null || undefined}>{children}</span>
      <span data-hidden>{longest}</span>
    </p>
  );
}
