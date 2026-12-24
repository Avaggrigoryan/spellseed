import type { Project } from '@spellseed/core';
import { t } from '../../../i18n/index.ts';
import { PlaceHead } from '../../../ui/index.ts';
import { hasWords, NeedsText } from '../NeedsText.tsx';

export function Words({ project }: { project: Project }) {
  return (
    <>
      <PlaceHead title={t('words.title')}>{t('words.intro')}</PlaceHead>
      {!hasWords(project) && (
        <NeedsText title={t('words.emptyTitle')}>{t('words.emptyBody')}</NeedsText>
      )}
    </>
  );
}
