import { useSignal } from '@preact/signals';
import type { Project, Verdict } from '@spellseed/core';
import { useState } from 'preact/hooks';
import { t, tx } from '../../../i18n/index.ts';
import { Button, Checkbox, Dialog, UserText } from '../../../ui/index.ts';
import type { Similar } from '../../../worker/word-cards.ts';
import type { Asked } from './answers.ts';

interface Props {
  project: Project;
  similar: Similar;
  onAnswer: (verdict: Verdict, words: Asked[]) => void;
  onClose: () => void;
}

/** After an odd word was answered: the others with the same letters can have their answer in one go. */
export function SimilarWords({ project, similar, onAnswer, onClose }: Props) {
  const [open, setOpen] = useState(false);
  const count = similar.words.length;
  const letters = <UserText language={project.language} size="plain">{similar.letters}</UserText>;
  return (
    <div class="ask-similar">
      <p>{tx('words.similar', { count, letters })}</p>
      <Button onClick={() => setOpen(true)}>{t('words.similarAnswer', { count })}</Button>
      <Button kind="quiet" onClick={onClose}>{t('common.close')}</Button>
      {open && <SimilarDialog project={project} similar={similar} onAnswer={onAnswer} onClose={() => setOpen(false)} />}
    </div>
  );
}

function SimilarDialog({ project, similar, onAnswer, onClose }: Props) {
  const { language } = project;
  const left = useSignal<ReadonlySet<string>>(new Set());
  const chosen = similar.words.filter(({ word }) => !left.value.has(word));
  const letters = <UserText language={language} size="plain">{similar.letters}</UserText>;
  const toggle = (word: string, checked: boolean) => {
    const next = new Set(left.value);
    if (checked) next.delete(word);
    else next.add(word);
    left.value = next;
  };
  return (
    <Dialog title={tx('words.similarTitle', { letters })} onClose={onClose}>
      <p>{t('words.similarBody')}</p>
      <ul class="similar-list" tabIndex={0} aria-label={t('words.similarList')}>
        {similar.words.map(({ word, count }) => (
          <li key={word}>
            <Checkbox
              label={<UserText language={language}>{word}</UserText>}
              hint={t('words.times', { count })}
              checked={!left.value.has(word)}
              onChecked={(checked) => toggle(word, checked)}
            />
          </li>
        ))}
      </ul>
      <div class="dialog-actions">
        <Button icon="cross" disabled={chosen.length === 0} onClick={() => onAnswer('no', chosen)}>
          {t('words.refuse', { count: chosen.length })}
        </Button>
        <Button icon="check" disabled={chosen.length === 0} onClick={() => onAnswer('yes', chosen)}>
          {t('words.accept', { count: chosen.length })}
        </Button>
        <Button kind="quiet" onClick={onClose}>{t('common.cancel')}</Button>
      </div>
    </Dialog>
  );
}
