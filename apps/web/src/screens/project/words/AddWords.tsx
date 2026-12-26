import { useSignal } from '@preact/signals';
import { acceptedAs, decisionsOn, tokenize, type Project } from '@spellseed/core';
import { useMemo } from 'preact/hooks';
import { t, tx } from '../../../i18n/index.ts';
import { href } from '../../../router.ts';
import { store } from '../../../state/index.ts';
import { Button, Dialog, TextArea, toast, UserText } from '../../../ui/index.ts';
import { offerUndo } from '../steps.ts';
import { asWritten } from './answers.ts';
import { recordMany } from './record.ts';

/** So many words are shown back, to see at a glance that they were read as they were meant. */
const SHOWN = 12;

/** Words that are in no text, written by somebody who is sure of them. */
export function AddWords({ project, onClose }: { project: Project; onClose: () => void }) {
  const { language } = project;
  const text = useSignal('');
  const { words, known, refused } = useMemo(() => sortOut(text.value, project), [text.value, project]);

  const add = (event: SubmitEvent) => {
    event.preventDefault();
    if (words.length === 0) return;
    recordMany('yes', words.map((word) => asWritten(project, word)), { key: 'words.stepAdd', values: { count: words.length } });
    toast(t('words.added', { count: words.length }), offerUndo());
    onClose();
  };

  return (
    <Dialog title={t('words.addTitle')} onClose={onClose}>
      <form class="stack" onSubmit={add}>
        <p>{t('words.addBody')}</p>
        <TextArea
          label={t('words.addLabel')}
          user={{ lang: language.tag, dir: language.direction }}
          rows={5}
          value={text.value}
          onValue={(value) => (text.value = value)}
        />
        <div class="stack" role="status" style={{ '--gap': 'var(--space-2)' }}>
          {text.value.trim() !== '' && words.length + known === 0 && <p>{t('words.addNothing')}</p>}
          {words.length > 0 && (
            <UserText language={language} block>
              {words.slice(0, SHOWN).join('  ')}
              {words.length > SHOWN && ' …'}
            </UserText>
          )}
          {known > 0 && <p>{t('words.addKnown', { count: known })}</p>}
          {refused > 0 && <p>{t('words.addRefused', { count: refused })}</p>}
        </div>
        <p class="soft">
          {tx('words.addList', {
            link: (label) => <a href={href({ name: 'project', id: store.summary.value!.id, place: 'texts' })}>{label}</a>,
          })}
        </p>
        <div class="dialog-actions">
          <Button kind="primary" type="submit" disabled={words.length === 0}>
            {t('words.addDo', { count: words.length })}
          </Button>
          <Button kind="quiet" onClick={onClose}>{t('common.cancel')}</Button>
        </div>
      </form>
    </Dialog>
  );
}

/** The words of a text that somebody still has to accept, each once. "Rose" is known when "rose" is, but not the other way round. */
export function sortOut(text: string, project: Project): { words: string[]; known: number; refused: number } {
  const found = [...new Set(Array.from(tokenize(text.normalize('NFC'), project.language), ({ word }) => word))];
  const words = found.filter((word) => !acceptedAs(word, project));
  return { words, known: found.length - words.length, refused: words.filter((word) => decisionsOn(word, project)[0]?.verdict === 'no').length };
}
