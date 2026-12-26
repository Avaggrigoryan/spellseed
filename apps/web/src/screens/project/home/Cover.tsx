import type { Grade, Project } from '@spellseed/core';
import { useEffect, useState } from 'preact/hooks';
import { t } from '../../../i18n/index.ts';
import { href } from '../../../router.ts';
import { store } from '../../../state/index.ts';
import { Squiggle, UserText } from '../../../ui/index.ts';

/** Long enough to see the name underlined, the way every other program shows it. */
const HOLD = 900;

/** The longest word of the name, as the reader counts letters: ẹ̀ is one. */
function lettersOf(name: string): number {
  const letters = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
  return Math.max(...name.split(/\s+/).map((word) => [...letters.segment(word)].length));
}

/** What can be said about how good it is. null while it is being measured for the first time. */
export type Standing = Exclude<Grade, 'not-enough-text'> | 'unmeasured' | null;

/** The moment it was all for: a language has a spell checker. */
export function Cover({ project: { language }, words, standing }: { project: Project; words: number; standing: Standing }) {
  const [isKnown, setKnown] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setKnown(true), HOLD);
    return () => clearTimeout(timer);
  }, []);

  const isGood = standing === 'usable' || standing === 'strong';
  const numbers = <a href={href({ name: 'project', id: store.summary.value!.id, place: 'try' })}>{t('home.coverWhy')}</a>;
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
      <div class="turns cover-note">
        <p data-hidden={!isGood || undefined}>
          <strong>{isGood && t(`try.grade_${standing}`)}</strong> {numbers}
        </p>
        {/* Keeps its room while nobody knows yet, or everything below would move once it is known. */}
        <p data-hidden={isGood || standing === null || undefined}>
          {t(standing === 'unmeasured' ? 'home.coverUnmeasured' : 'home.coverDraft')} {numbers}
        </p>
      </div>
    </header>
  );
}
