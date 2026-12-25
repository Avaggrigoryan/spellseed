import { signal } from '@preact/signals';
import type { Project } from '@spellseed/core';
import { useEffect, useRef, useState } from 'preact/hooks';
import { t } from '../../../i18n/index.ts';
import { route } from '../../../router.ts';
import { store } from '../../../state/index.ts';
import { Button, PlaceHead } from '../../../ui/index.ts';
import { hasWords, NeedsText } from '../NeedsText.tsx';
import { AddWords } from './AddWords.tsx';
import { OneByOne } from './OneByOne.tsx';
import { Rule } from './Rule.tsx';
import { ANYTHING, query, WordList } from './WordList.tsx';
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
    query.value = ANYTHING;
  }
  const [adding, setAdding] = useState(false);
  const ways = useRef<HTMLDivElement>(null);
  const asked = route.value.name === 'project' && route.value.word;
  useEffect(() => {
    if (asked) way.value = 'one';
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
              query.value = { ...ANYTHING, standing: 'auto' };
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
