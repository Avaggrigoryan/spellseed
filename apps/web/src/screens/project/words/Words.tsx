import { signal } from '@preact/signals';
import type { Project } from '@spellseed/core';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { t } from '../../../i18n/index.ts';
import { route } from '../../../router.ts';
import { store } from '../../../state/index.ts';
import { Button, PlaceHead } from '../../../ui/index.ts';
import { hasWords, NeedsText } from '../NeedsText.tsx';
import { AddWords } from './AddWords.tsx';
import { OneByOne } from './OneByOne.tsx';
import { Rule } from './Rule.tsx';
import { showWords, WordList } from './WordList.tsx';
import { YourName } from './YourName.tsx';
import './words.css';

type Way = 'one' | 'list';

/** How somebody goes through the words, kept while they look at other places. */
const way = signal<Way>('one');
/** The project the list was last used with. Another one starts afresh. */
let lastProject = '';

export function Words({ project }: { project: Project }) {
  const { id } = store.summary.value!;
  if (id !== lastProject) {
    lastProject = id;
    way.value = 'one';
    showWords();
  }
  const [adding, setAdding] = useState(false);
  const ways = useRef<HTMLDivElement>(null);
  const asked = route.value.name === 'project' && route.value.word;
  useLayoutEffect(() => {
    if (!asked) return;
    way.value = 'one';
    // The question stands right below, and may be far from where the word was tapped. Not only when the word is there:
    // on a slow computer, the page would then move away from under the hand.
    ways.current?.scrollIntoView({ block: 'nearest' });
  }, [asked]);

  const hasAny = hasWords(project) || project.decisions.size > 0;
  return (
    <>
      {hasAny ? (
        <>
          {/* Without a sentence about the place: the word to answer about says it better, and has to be in view at once. */}
          <div class="words-head">
            <PlaceHead title={t('words.title')} />
            <div class="row ways" ref={ways} role="group" aria-label={t('words.ways')}>
              <Button pressed={way.value === 'one'} onClick={() => (way.value = 'one')}>{t('words.oneByOne')}</Button>
              <Button pressed={way.value === 'list'} onClick={() => (way.value = 'list')}>{t('words.all')}</Button>
            </div>
          </div>
          {way.value === 'one' ? <OneByOne project={project} /> : <WordList project={project} onAdd={() => setAdding(true)} />}
          <YourName />
          <Rule
            project={project}
            onShow={() => {
              showWords('auto');
              way.value = 'list';
              ways.current!.scrollIntoView();
              ways.current!.querySelector<HTMLElement>('button:last-child')!.focus();
            }}
          />
        </>
      ) : (
        <>
          <PlaceHead title={t('words.title')}>{t('words.intro')}</PlaceHead>
          <NeedsText title={t('words.emptyTitle')}>{t('words.emptyBody')}</NeedsText>
          <div class="row">
            <Button onClick={() => setAdding(true)}>{t('words.add')}</Button>
          </div>
        </>
      )}
      {adding && <AddWords project={project} onClose={() => setAdding(false)} />}
    </>
  );
}
