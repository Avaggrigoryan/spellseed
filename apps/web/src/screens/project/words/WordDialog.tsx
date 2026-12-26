import { useSignal } from '@preact/signals';
import type { Project } from '@spellseed/core';
import { t } from '../../../i18n/index.ts';
import { store, useLive, worker } from '../../../state/index.ts';
import { Button, Dialog, Notice, Progress } from '../../../ui/index.ts';
import { Ask } from './Ask.tsx';
import { record } from './record.ts';
import { WordFacts } from './WordFacts.tsx';

/** One word of the list with everything about it, without losing one's place in the list. */
export function WordDialog({ project, word, onClose }: { project: Project; word: string; onClose: () => void }) {
  const writing = useSignal(false);
  const { value: { value: card }, error } = useLive(
    () => store.project.value && { word, isRow: true },
    (question) => worker.call('wordCard', question),
  );
  return (
    <Dialog title={t('words.ask')} onClose={onClose}>
      {card ? (
        <div class="word-dialog">
          <Ask
            project={project}
            card={card}
            onAnswer={(answer) => {
              record(answer, card);
              onClose();
            }}
            writing={writing.value}
            onWriting={(open) => (writing.value = open)}
          />
          <WordFacts project={project} card={card} />
          <div class="dialog-actions">
            <Button onClick={onClose}>{t('common.close')}</Button>
          </div>
        </div>
      ) : error.value ? (
        <Notice kind="problem"><p>{t('words.failed', { reason: error.value.message })}</p></Notice>
      ) : (
        <Progress label={t('words.reading')} />
      )}
    </Dialog>
  );
}
