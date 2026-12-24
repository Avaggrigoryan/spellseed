import type { Project } from '@spellseed/core';
import { t } from '../../../i18n/index.ts';
import { PlaceHead } from '../../../ui/index.ts';
import { hasWords, NeedsText } from '../NeedsText.tsx';

export function Letters({ project }: { project: Project }) {
  return (
    <>
      <PlaceHead title={t('letters.title')}>{t('letters.intro')}</PlaceHead>
      {!hasWords(project) && (
        <NeedsText title={t('letters.emptyTitle')}>{t('letters.emptyBody')}</NeedsText>
      )}
    </>
  );
}
