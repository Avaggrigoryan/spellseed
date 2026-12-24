import type { Project } from '@spellseed/core';
import { t } from '../../../i18n/index.ts';
import { PlaceHead } from '../../../ui/index.ts';
import { hasWords, NeedsText } from '../NeedsText.tsx';

export function TakeHome({ project }: { project: Project }) {
  return (
    <>
      <PlaceHead title={t('home.title')}>{t('home.intro')}</PlaceHead>
      {!hasWords(project) && (
        <NeedsText title={t('home.emptyTitle')}>{t('home.emptyBody')}</NeedsText>
      )}
    </>
  );
}
