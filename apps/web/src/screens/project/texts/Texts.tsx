import type { Project } from '@spellseed/core';
import { t, tx } from '../../../i18n/index.ts';
import { Empty, PlaceHead, UserText } from '../../../ui/index.ts';

export function Texts({ project }: { project: Project }) {
  const { language, sources } = project;
  return (
    <>
      <PlaceHead title={t('texts.title')}>
        {tx('texts.intro', { language: <UserText language={language} size="plain">{language.name}</UserText> })}
      </PlaceHead>
      {sources.length === 0 && (
        <Empty title={t('texts.emptyTitle')}>
          <p>{t('texts.emptyBody')}</p>
        </Empty>
      )}
    </>
  );
}
