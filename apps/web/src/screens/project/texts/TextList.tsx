import { useSignal } from '@preact/signals';
import type { Project, Source } from '@spellseed/core';
import { t, tx } from '../../../i18n/index.ts';
import { store, worker, type ChangeLabel, type ProjectChange } from '../../../state/index.ts';
import type { Live } from '../../../state/live.ts';
import { Button, Progress, toast, UserText } from '../../../ui/index.ts';
import type { TextFacts } from '../../../worker/text-facts.ts';
import { isSeen, setSeen } from './seen-notes.ts';
import { TextDetails } from './TextDetails.tsx';
import { LeftOut, TextNote } from './TextNotes.tsx';

interface Props {
  project: Project;
  facts: Live<TextFacts>;
  /** Ids of the texts that have just come in. */
  fresh: ReadonlySet<string>;
}

export function TextList({ project, facts, fresh }: Props) {
  const editing = useSignal<string | null>(null);
  const { sources, clean } = project;
  const found = facts.value.value;
  const hidden = found?.notes.filter(isSeen) ?? [];
  const edited = sources.find(({ id }) => id === editing.value);
  return (
    <section class="stack" aria-labelledby="texts-list">
      <h2 id="texts-list" class="texts-list-title">
        {t('texts.listOfTexts', { count: sources.length })}
      </h2>
      {facts.error.value && <p>{t('common.unexpected', { reason: facts.error.value.message })}</p>}
      <ul class="ruled">
        {sources.map((source) => (
          <li key={source.id} class="stack text-row" data-fresh={fresh.has(source.id) || undefined}>
            <TextRow project={project} source={source} words={found?.words[source.id] ?? source.words} onEdit={() => (editing.value = source.id)} />
            {found?.notes
              .filter((note) => note.source === source.id && !isSeen(note))
              .map((note) => <TextNote key={`${note.kind} ${note.looksLike ?? ''}`} project={project} note={note} />)}
            <LeftOut project={project} lines={clean.excludedLines.filter((key) => key.startsWith(`${source.id}:`))} />
          </li>
        ))}
      </ul>
      {/* Below the list, which would move away from under the hand once this is done. */}
      {!found && facts.busy.value && <Progress label={t('texts.checking')} />}
      {hidden.length > 0 && (
        <div>
          <Button kind="quiet" onClick={() => setSeen(hidden, false)}>
            {t('texts.showNotes', { count: hidden.length })}
          </Button>
        </div>
      )}
      {edited && <TextDetails project={project} source={edited} onClose={() => (editing.value = null)} />}
    </section>
  );
}

function TextRow({ project, source, words, onEdit }: { project: Project; source: Source; words: number; onEdit: () => void }) {
  const { language } = project;
  const { title, author, licence, permission, shareText, text } = source;
  const theirs = (value: string) => <UserText language={language} size="plain">{value}</UserText>;
  return (
    <>
      <div class="text-row-head">
        <h3 class="text-row-title">
          <UserText language={language}>{title}</UserText>
        </h3>
        <p class="text-row-count">{t('common.words', { count: words })}</p>
      </div>
      <ul class="row soft text-row-credit">
        {author && <li>{tx('texts.by', { author: theirs(author) })}</li>}
        {licence && <li>{tx('texts.licence', { licence: <span translate={false}>{licence}</span> })}</li>}
        {permission && <li>{tx('texts.permission', { permission: theirs(permission) })}</li>}
        {!author && !licence && !permission && <li>{t('texts.noCredit')}</li>}
      </ul>
      {text === undefined ? (
        <p>{t('texts.missing')}</p>
      ) : (
        !shareText && <p>{t('texts.keptOut')}</p>
      )}
      <div class="row text-row-actions">
        <Button kind="quiet" onClick={onEdit} label={t('texts.editOne', { title })}>
          {t('texts.edit')}
        </Button>
        <Button kind="quiet" onClick={() => void remove(source)} label={t('texts.removeOne', { title })}>
          {t('texts.remove')}
        </Button>
      </div>
    </>
  );
}

/** Takes the text out, together with what was said about its lines. */
async function remove(source: Source): Promise<void> {
  const project = store.project.value!;
  const { sources, clean, sharedCounts } = project;
  if (!sources.some(({ id }) => id === source.id)) return;
  const label: ChangeLabel = { key: 'texts.stepRemove', values: { title: source.title } };
  const excludedLines = clean.excludedLines.filter((key) => !key.startsWith(`${source.id}:`));
  const set: ProjectChange['set'] = {
    sources: sources.filter(({ id }) => id !== source.id),
    ...(excludedLines.length < clean.excludedLines.length && { clean: { ...clean, excludedLines } }),
  };
  if (sharedCounts) {
    set.sharedCounts = await worker.call('sharedCountsWithout', { id: source.id });
    // Worked out for a project that has moved on meanwhile. Rare, and quick to do again.
    if (store.project.peek() !== project) return remove(source);
  }
  store.edit({ set }, label);
  // Without the text nobody can say which of the words that came with the project were in it.
  const wordsStay = sharedCounts !== undefined && source.text === undefined && set.sources!.some(({ text }) => text === undefined);
  toast(t(wordsStay ? 'texts.removedWordsStay' : 'texts.removed', { title: source.title }), {
    label: t('common.undo'),
    run() {
      // The message stays until it is used, and by then other steps may lie on top of this one.
      if (store.canUndo.value === label) store.undo();
      else toast(t('texts.undoLater'));
    },
  });
}
