import { computed } from '@preact/signals';
import type { Project } from '@spellseed/core';
import { t } from '../../../i18n/index.ts';
import { store, useLive, worker } from '../../../state/index.ts';
import { PlaceHead, Progress } from '../../../ui/index.ts';
import { APOSTROPHE_SIGNS } from '../../../worker/signs.ts';
import { hasWords, NeedsText } from '../NeedsText.tsx';
import { Alphabet } from './Alphabet.tsx';
import { Counting, isRespelled } from './counting.ts';
import { MixedWords } from './MachineView.tsx';
import { Settings } from './Settings.tsx';
import { Unusual } from './Unusual.tsx';
import './letters.css';

const project = store.project;
const isReady = computed(() => project.value !== null && hasWords(project.value));

export function Letters({ project: current }: { project: Project }) {
  const live = useLive(
    () => (isReady.value ? project.value : null),
    async (about) => ({ about, facts: await worker.call('letterFacts') }),
  );
  const { about, facts } = live.value.value ?? {};
  return (
    <div class="stack letters">
      <PlaceHead title={t('letters.title')}>{t('letters.intro')}</PlaceHead>
      {!hasWords(current) && <NeedsText title={t('letters.emptyTitle')}>{t('letters.emptyBody')}</NeedsText>}
      {live.error.value && <p>{t('common.unexpected', { reason: live.error.value.message })}</p>}
      {!facts && live.busy.value && <Progress label={t('letters.working')} />}
      {facts && (
        <Counting.Provider value={live.busy}>
          <Unusual project={current} facts={facts} isOutdated={isRespelled(about!, current)} />
          <MixedWords facts={facts} language={current.language} />
          <Alphabet project={current} facts={facts} />
          <Settings project={current} facts={facts} apostrophes={[...APOSTROPHE_SIGNS]} />
        </Counting.Provider>
      )}
    </div>
  );
}
