import { isDraft, type Project } from '@spellseed/core';
import { useEffect, useState } from 'preact/hooks';
import { t } from '../../../i18n/index.ts';
import { href } from '../../../router.ts';
import { store } from '../../../state/index.ts';
import { Squiggle, UserText } from '../../../ui/index.ts';
import type { Measurement } from '../try/use-report.ts';

/** Long enough to see the name underlined, the way every other program shows it. */
const HOLD = 900;

/** The longest word of the name, as the reader counts letters: ẹ̀ is one. */
function lettersOf(name: string): number {
  const letters = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
  return Math.max(...name.split(/\s+/).map((word) => [...letters.segment(word)].length));
}

/** The moment it was all for: a language has a spell checker. */
export function Cover({ project: { language }, words, measurement }: { project: Project; words: number; measurement: Measurement }) {
  const [isKnown, setKnown] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setKnown(true), HOLD);
    return () => clearTimeout(timer);
  }, []);

  const { report, isCurrent, hasNoText } = measurement;
  const isMeasured = isCurrent && report !== null && report.grade !== 'not-enough-text';
  const isUnmeasured = hasNoText || (isCurrent && report?.grade === 'not-enough-text');
  return (
    <header class="cover on-field">
      <h1 class="cover-title">{t('home.title')}</h1>
      <p class="cover-name" style={{ '--letters': lettersOf(language.name) }}>
        <UserText language={language} size="plain">
          <Squiggle known={isKnown}>{language.name}</Squiggle>
        </UserText>
      </p>
      <p class="cover-line">{t('home.coverLine')}</p>
      <p class="cover-words">{t('home.coverWords', { count: words })}</p>
      {isUnmeasured || (isMeasured && isDraft(report)) ? (
        <p class="cover-note">
          {t(isUnmeasured ? 'home.coverUnmeasured' : 'home.coverDraft')}{' '}
          <a href={href({ name: 'project', id: store.summary.value!.id, place: 'try' })}>{t('home.coverWhy')}</a>
        </p>
      ) : null}
    </header>
  );
}
