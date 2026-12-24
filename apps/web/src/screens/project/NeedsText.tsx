import type { Project } from '@spellseed/core';
import type { ComponentChildren } from 'preact';
import { t } from '../../i18n/index.ts';
import { go } from '../../router.ts';
import { store } from '../../state/index.ts';
import { Button, Empty } from '../../ui/index.ts';

/** Texts, or the word counts of a project that came without its texts. */
export function hasWords(project: Project): boolean {
  return project.sources.length > 0 || Boolean(project.sharedCounts?.size);
}

/** For the places that have nothing to show before there is a text: says so and leads there. */
export function NeedsText({ title, children }: { title: string; children: ComponentChildren }) {
  return (
    <Empty title={title}>
      <p>{children}</p>
      <Button kind="primary" onClick={() => go({ name: 'project', id: store.summary.value!.id, place: 'texts' })}>
        {t('shell.goToTexts')}
      </Button>
    </Empty>
  );
}
