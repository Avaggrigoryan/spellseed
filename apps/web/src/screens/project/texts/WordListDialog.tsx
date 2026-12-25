import { useSignal } from '@preact/signals';
import type { Project } from '@spellseed/core';
import { useEffect, useLayoutEffect, useRef } from 'preact/hooks';
import { t, tx } from '../../../i18n/index.ts';
import { store, worker } from '../../../state/index.ts';
import { Button, Dialog, FileDrop, Notice, Progress, toast, UserText } from '../../../ui/index.ts';
import type { NeedsEncoding, ReadList } from '../../../worker/reading.ts';
import { signature } from '../words/reviewer.ts';
import { EncodingChoice } from './EncodingChoice.tsx';
import { problemText, type FileProblem } from './intake.ts';
import { withoutText } from './without-text.ts';

export interface ListFile {
  name: string;
  bytes: Uint8Array;
  /** The text this was taken for at first. It goes when the list is accepted. */
  replaces?: string;
}

const ACCEPT = '.txt,.csv,.tsv,.dic';
const SAMPLES = 24;

/** From all parts of the list: its first page alone may be all names or all one letter. */
export function samplesOf(words: readonly string[]): string[] {
  if (words.length <= SAMPLES) return [...words];
  return Array.from({ length: SAMPLES }, (_, index) => words[Math.floor((index * words.length) / SAMPLES)]!);
}

/** A ready list of words becomes decisions, after a look at what is in it. */
export function WordListDialog({ project, file: given, onClose }: { project: Project; file: ListFile | null; onClose: () => void }) {
  const file = useSignal(given);
  const answer = useSignal<ReadList | NeedsEncoding | null>(null);
  const problem = useSignal<{ problem: FileProblem['problem']; detail?: string } | null>(null);
  const { language } = project;
  const fail = (error: unknown) => (problem.value = { problem: 'failed', detail: error instanceof Error ? error.message : String(error) });

  const read = async (next: ListFile, encoding?: string) => {
    file.value = next;
    answer.value = null;
    problem.value = null;
    try {
      const result = await worker.call('readList', { name: next.name, bytes: next.bytes, encoding });
      if ('problem' in result) problem.value = result;
      else answer.value = result;
    } catch (error) {
      fail(error);
    }
  };
  const open = async (chosen: File) => {
    try {
      await read({ name: chosen.name, bytes: new Uint8Array(await chosen.arrayBuffer()) });
    } catch {
      problem.value = { problem: 'unreadable' };
    }
  };
  useEffect(() => {
    if (given) void read(given);
  }, []);

  /** For a list that takes the place of a text, the worker may have to count the words that came with the project anew. */
  const isAccepting = useSignal(false);
  const isClosed = useRef(false);
  useLayoutEffect(() => () => void (isClosed.current = true), []);
  const accept = async ({ title, words }: ReadList) => {
    // On a slow computer somebody may press twice.
    if (isAccepting.value) return;
    isAccepting.value = true;
    const here = store.summary.value!.id;
    const { replaces } = file.value!;
    let set;
    try {
      set = replaces === undefined ? null : await withoutText(replaces);
    } catch (error) {
      isAccepting.value = false;
      return fail(error);
    }
    if (isClosed.current || store.summary.value?.id !== here) return;
    const by = signature();
    store.edit(
      { decisions: words.map((word) => [word, { word, verdict: 'yes', ...by, note: title }]), ...(set && { set }) },
      { key: 'texts.stepList', values: { count: words.length } },
    );
    onClose();
    toast(t('texts.listAccepted', { count: words.length }));
  };

  const list = answer.value && 'words' in answer.value ? answer.value : null;
  const previews = answer.value && 'previews' in answer.value ? answer.value.previews : null;
  return (
    <Dialog title={t('texts.listTitle')} onClose={onClose}>
      <div class="stack">
        {!list && !previews && (
          <>
            <p>{t('texts.listBody')}</p>
            <p>{t('texts.listRights')}</p>
          </>
        )}
        {problem.value && (
          <Notice kind="problem">
            <p>{problemText(problem.value.problem, problem.value.detail)}</p>
          </Notice>
        )}
        {(!file.value || problem.value) && (
          <FileDrop title={t('texts.listDrop')} hint={t('texts.listFormats')} accept={ACCEPT} onFiles={([chosen]) => void open(chosen!)} />
        )}
        {file.value && !answer.value && !problem.value && <Progress label={t('texts.reading', { count: 1 })} />}
        {previews && (
          <EncodingChoice
            title={tx('texts.encodingQuestion', { file: <strong translate={false}>{file.value!.name}</strong> })}
            language={language}
            previews={previews}
            others={0}
            onChoose={(encoding) => void read(file.value!, encoding)}
            onNone={onClose}
          />
        )}
        {list && <ListPreview list={list} project={project} />}
      </div>
      <div class="dialog-actions">
        {list && list.words.length > 0 && (
          <Button kind="primary" disabled={isAccepting.value} onClick={() => void accept(list)}>
            {t('texts.listAccept', { count: list.words.length })}
          </Button>
        )}
        <Button onClick={onClose}>{t(list && list.words.length === 0 ? 'common.close' : 'common.cancel')}</Button>
      </div>
    </Dialog>
  );
}

function ListPreview({ list, project: { language } }: { list: ReadList; project: Project }) {
  const { words, decided, inTexts, skipped, unfit, isDictionary } = list;
  const theirs = (text: string) => <UserText language={language} size="plain">{text}</UserText>;
  return (
    <>
      <p class="list-count">{t('texts.listCount', { count: words.length })}</p>
      {words.length > 0 && (
        <>
          <p>{t('texts.listSamples')}</p>
          <p class="list-samples">
            <UserText language={language}>{samplesOf(words).join('  ')}</UserText>
          </p>
          <p>{t('texts.listMeans')}</p>
        </>
      )}
      <ul class="stack list-facts">
        {inTexts > 0 && <li>{t('texts.listInTexts', { count: inTexts })}</li>}
        {decided > 0 && <li>{t('texts.listDecided', { count: decided })}</li>}
        {unfit.count > 0 && (
          <li>
            {t('texts.listUnfit', { count: unfit.count })} {theirs(unfit.examples.join('  '))}
          </li>
        )}
        {skipped > 0 && <li>{t('texts.listSkipped', { count: skipped })}</li>}
        {isDictionary && <li>{t('texts.listDictionary')}</li>}
      </ul>
    </>
  );
}
