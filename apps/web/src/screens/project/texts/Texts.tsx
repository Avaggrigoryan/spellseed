import { useSignal } from '@preact/signals';
import { IMPORT_EXTENSIONS, writingFit, type Project } from '@spellseed/core';
import { useLayoutEffect } from 'preact/hooks';
import { t, tx } from '../../../i18n/index.ts';
import { overview } from '../../../state/index.ts';
import { Button, Empty, FileDrop, Notice, PlaceHead, Progress, UserText } from '../../../ui/index.ts';
import { AddFiles } from './AddFiles.tsx';
import { useTextFacts } from './facts.ts';
import { HowMuch } from './HowMuch.tsx';
import { intake } from './intake.ts';
import { IntakeNews } from './IntakeNews.tsx';
import { PasteDialog } from './PasteDialog.tsx';
import { TextList } from './TextList.tsx';
import { WordListDialog, type ListFile } from './WordListDialog.tsx';
import './texts.css';

/** Dictionaries as well: they cannot be read here, but whoever chooses one is told where it goes. */
const ACCEPT = [...IMPORT_EXTENSIONS, '.oxt', '.xpi', '.aff', '.dic'].join(',');

export function Texts({ project }: { project: Project }) {
  const { language, sources } = project;
  /** What is in the paste window, null while it is closed. */
  const pasting = useSignal<string | null>(null);
  const listing = useSignal<ListFile | 'choose' | null>(null);
  const news = intake();
  const facts = useTextFacts();
  const now = overview.value.value;
  const over = useFilesFromAnywhere((files) => void news.take(files), (text) => (pasting.value = text));

  const otherWays = (
    <>
      <Button onClick={() => (pasting.value = '')}>{t('texts.paste')}</Button>
      <Button kind="quiet" onClick={() => (listing.value = 'choose')}>
        {t('texts.useList')}
      </Button>
    </>
  );
  return (
    <div class="stack texts" data-over={over.value || undefined}>
      <PlaceHead title={t('texts.title')}>
        {tx('texts.intro', { language: <UserText language={language} size="plain">{language.name}</UserText> })}
      </PlaceHead>
      {writingFit(language.tag).fit === 'poor' && (
        <Notice kind="problem" title={t('texts.noSpacesTitle')}>
          <p>{t('texts.noSpaces')}</p>
        </Notice>
      )}
      {sources.length === 0 ? (
        <Empty title={t('texts.emptyTitle')}>
          <p>{t('texts.emptyBody')}</p>
          <div class="texts-first">
            <FileDrop title={t('texts.dropTitle')} hint={t('texts.formats')} accept={ACCEPT} multiple onFiles={(files) => void news.take(files)} />
          </div>
          <div class="row">{otherWays}</div>
        </Empty>
      ) : (
        <div class="stack texts-add">
          <div class="row">
            <AddFiles accept={ACCEPT} onFiles={(files) => void news.take(files)} />
            {otherWays}
          </div>
          <p class="soft small">{t('texts.dropAnywhere')}</p>
        </div>
      )}
      <IntakeNews news={news} language={language} onList={(file) => (listing.value = file)} />
      {sources.length > 0 && (now || !overview.busy.value ? (
        <>
          {now && <HowMuch now={now} sources={sources} facts={facts.value.value} />}
          <TextList project={project} facts={facts} fresh={news.fresh.value} />
        </>
      ) : (
        <Progress label={t('texts.checking')} />
      ))}
      {over.value && <p class="texts-drop-here">{t('texts.dropNow')}</p>}
      {pasting.value !== null && <PasteDialog language={language} text={pasting.value} onClose={() => (pasting.value = null)} />}
      {listing.value !== null && (
        <WordListDialog project={project} file={listing.value === 'choose' ? null : listing.value} onClose={() => (listing.value = null)} />
      )}
    </div>
  );
}

const hasFiles = (event: DragEvent) => event.dataTransfer?.types.includes('Files') ?? false;
const isBusyElsewhere = (target: EventTarget | null) =>
  document.querySelector('dialog[open]') !== null || (target instanceof Element && target.matches('input, textarea, select, [contenteditable]'));

/** Files dropped anywhere on the page, and files or text from the clipboard. Tells whether files are held over it. */
function useFilesFromAnywhere(onFiles: (files: File[]) => void, onText: (text: string) => void) {
  const over = useSignal(false);
  useLayoutEffect(() => {
    const listeners = {
      dragover(event: DragEvent) {
        if (!hasFiles(event) || document.querySelector('dialog[open]')) return;
        event.preventDefault();
        over.value = true;
      },
      dragleave(event: DragEvent) {
        // Only when it leaves the window: between two elements there is always the next one.
        if (event.relatedTarget === null) over.value = false;
      },
      drop(event: DragEvent) {
        over.value = false;
        // The box for files has taken them already.
        if (event.defaultPrevented || !hasFiles(event) || document.querySelector('dialog[open]')) return;
        event.preventDefault();
        onFiles([...event.dataTransfer!.files]);
      },
      // Outside of text fields, Safari only offers "Paste" in its menus when the page cancels this event.
      beforepaste(event: Event) {
        if (!isBusyElsewhere(event.target)) event.preventDefault();
      },
      paste(event: ClipboardEvent) {
        if (isBusyElsewhere(event.target)) return;
        // Otherwise the browser would paste it, too, into the field of the dialog that opens for it.
        event.preventDefault();
        const text = event.clipboardData?.getData('text/plain') ?? '';
        // Cells of a spreadsheet come with a picture of themselves.
        const files = [...(event.clipboardData?.files ?? [])].filter(({ type }) => text.trim() === '' || !type.startsWith('image/'));
        if (files.length > 0) onFiles(files);
        else if (text.trim() !== '') onText(text);
      },
    };
    for (const [name, listener] of Object.entries(listeners)) document.addEventListener(name, listener as EventListener);
    return () => {
      for (const [name, listener] of Object.entries(listeners)) document.removeEventListener(name, listener as EventListener);
    };
  }, []);
  return over;
}
