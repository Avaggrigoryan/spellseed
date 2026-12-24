import type { Project } from '@spellseed/core';
import { t } from '../../../i18n/index.ts';
import { PlaceHead } from '../../../ui/index.ts';
import { hasWords, NeedsText } from '../NeedsText.tsx';

export function TryIt({ project }: { project: Project }) {
  return (
    <>
      <PlaceHead title={t('try.title')}>{t('try.intro')}</PlaceHead>
      {!hasWords(project) && (
        <NeedsText title={t('try.emptyTitle')}>{t('try.emptyBody')}</NeedsText>
      )}
    </>
  );
}
