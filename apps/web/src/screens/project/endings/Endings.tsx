import type { Project } from '@spellseed/core';
import { t } from '../../../i18n/index.ts';
import { PlaceHead } from '../../../ui/index.ts';
import { hasWords, NeedsText } from '../NeedsText.tsx';

export function Endings({ project }: { project: Project }) {
  return (
    <>
      <PlaceHead title={t('endings.title')}>{t('endings.intro')}</PlaceHead>
      {!hasWords(project) && (
        <NeedsText title={t('endings.emptyTitle')}>{t('endings.emptyBody')}</NeedsText>
      )}
    </>
  );
}
