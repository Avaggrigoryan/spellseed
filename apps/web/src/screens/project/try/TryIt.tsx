import type { Project } from '@spellseed/core';
import { t } from '../../../i18n/index.ts';
import { store } from '../../../state/index.ts';
import { PlaceHead } from '../../../ui/index.ts';
import { hasWords, NeedsText } from '../NeedsText.tsx';
import { Report } from './Report.tsx';
import { TryText } from './TryText.tsx';

export function TryIt({ project }: { project: Project }) {
  const id = store.summary.value!.id;
  return (
    <>
      <PlaceHead title={t('try.title')}>{t('try.intro')}</PlaceHead>
      {hasWords(project) ? (
        <>
          <TryText key={`text/${id}`} project={project} />
          <Report key={`report/${id}`} project={project} />
        </>
      ) : (
        <NeedsText title={t('try.emptyTitle')}>{t('try.emptyBody')}</NeedsText>
      )}
    </>
  );
}
