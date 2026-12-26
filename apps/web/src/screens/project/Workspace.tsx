import { signal } from '@preact/signals';
import { openDifferences, type Project } from '@spellseed/core';
import type { ComponentType } from 'preact';
import { useEffect, useLayoutEffect, useRef } from 'preact/hooks';
import { t } from '../../i18n/index.ts';
import { go, href, PLACES, type Place } from '../../router.ts';
import { chooseFile, mergeProjectFile, openProjectFile, PROJECT_FILES, saveAsFile } from '../../state/files.ts';
import { store } from '../../state/index.ts';
import { loadLettersOf } from '../../typeface.ts';
import { announce, Button, ButtonLink, LanguageMenu, Main, Mark, Menu, Notice, Tabs, toast } from '../../ui/index.ts';
import { Differences } from './differences/Differences.tsx';
import { Endings } from './endings/Endings.tsx';
import { TakeHome } from './home/TakeHome.tsx';
import { Letters } from './letters/Letters.tsx';
import { PageSheet } from './PageSheet.tsx';
import { redo, undo } from './steps.ts';
import { Texts } from './texts/Texts.tsx';
import { TryIt } from './try/TryIt.tsx';
import { Words } from './words/Words.tsx';
import './workspace.css';

const SCREENS: Record<Place, ComponentType<{ project: Project }>> = {
  texts: Texts,
  letters: Letters,
  words: Words,
  endings: Endings,
  try: TryIt,
  home: TakeHome,
  differences: Differences,
};

/** Where the page of text stays in view: the places that make its squiggles go. */
const WITH_PAGE = new Set<Place>(['texts', 'letters', 'words', 'endings', 'differences']);

/** Text fields have an undo of their own, and people expect that one while they type. */
const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement && (target.isContentEditable || target.matches('textarea, select, input:not([type=checkbox], [type=radio])'));

function useUndoKeys(): void {
  useLayoutEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || isTyping(event.target)) return;
      if (document.querySelector('dialog[open]')) return;
      const key = event.key.toLowerCase();
      if (key === 'z' || key === 'y') {
        event.preventDefault();
        if (key === 'y' || event.shiftKey) redo();
        else undo();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);
}

/** The frame around the six places of an open project. */
export function Workspace({ project, place }: { project: Project; place: Place }) {
  const summary = store.summary.value!;
  const { language } = project;
  const placeName = t(`shell.place_${place}`);
  const Screen = SCREENS[place];
  const open = openDifferences(project).length;
  useUndoKeys();

  const shown = useRef(place);
  useLayoutEffect(() => {
    // Like every new screen, another place starts at its top.
    if (shown.current !== place) scrollTo(0, 0);
    shown.current = place;
  }, [place]);

  useEffect(() => {
    // Another text may bring other letters.
    void loadLettersOf(project);
  }, [project.sources]);

  useEffect(() => {
    document.title = t('shell.documentTitle', { place: placeName, project: summary.title });
    announce(placeName);
  }, [placeName, summary.title]);

  return (
    <div class="workspace">
      <header class="workspace-bar">
        <a class="workspace-home" href={href({ name: 'front' })} aria-label={t('shell.home')}>
          <Mark />
        </a>
        <div>
          {/* A long one is cut at its own end, whichever way the interface runs. */}
          <p class="workspace-title" lang={language.tag} dir="auto" translate={false}>
            {summary.title}
          </p>
          <SaveNote />
        </div>
        <LanguageMenu />
        <Menu
          label={t('shell.menu')}
          items={[
            { label: t('common.undo'), run: undo, disabled: !store.canUndo.value },
            { label: t('common.redo'), run: redo, disabled: !store.canRedo.value },
            { label: t('shell.menuSave'), run: () => void saveAsFile(), apart: true },
            { label: t('shell.menuOpen'), run: () => chooseFile(PROJECT_FILES, (file) => void openProjectFile(file)) },
            { label: t('shell.menuMerge'), run: () => chooseFile('.spellseed', (file) => void mergeProjectFile(file)) },
            ...(open > 0 ? [{ label: t('shell.menuDifferences', { count: open }), run: () => go({ name: 'project', id: summary.id, place: 'differences' }) }] : []),
            { label: t('shell.menuDetails'), run: () => go({ name: 'project', id: summary.id, place: 'home' }) },
            { label: t('shell.menuClose'), run: () => go({ name: 'front' }), apart: true },
          ]}
        />
      </header>
      <Tabs
        label={t('shell.places')}
        items={PLACES.map((entry) => ({
          href: href({ name: 'project', id: summary.id, place: entry }),
          label: t(`shell.place_${entry}`),
          current: entry === place,
        }))}
      />
      <div class="workspace-body" data-with-page={WITH_PAGE.has(place) || undefined}>
        {WITH_PAGE.has(place) && <PageSheet />}
        <Main class="workspace-main">
          <StandingNotes differences={place === 'differences' ? 0 : open} place={place} />
          <Screen project={project} />
        </Main>
      </div>
      <footer class="workspace-foot">
        <LanguageMenu />
      </footer>
    </div>
  );
}

function SaveNote() {
  const { state } = store.saveState.value;
  const text = !store.lasting || state === 'failed' ? t('shell.saveFailed') : state === 'saving' ? t('shell.saving') : t('shell.saved');
  return (
    <p class="workspace-saved" data-state={state}>
      {text}
    </p>
  );
}

const REMINDED = 'spellseed.reminded';
const exampleSeen = signal(false);
const reminded = signal(true);
try {
  reminded.value = localStorage.getItem(REMINDED) !== null;
} catch {
  // No storage at all: then there is a more serious note than this one.
}

/** What people have to know about the project as a whole. At most one at a time, the most important first. */
function StandingNotes({ differences, place }: { differences: number; place: Place }) {
  const { id, example, texts } = store.summary.value!;
  // Until it could be stored, and not only when it has just failed: with the next step, it is tried again.
  const unsaved = store.unsaved.value.get(id);
  const saveButton = <Button onClick={() => void saveAsFile()}>{t('shell.menuSave')}</Button>;
  const saveAgain = async () => {
    await store.saveAgain();
    if (store.unsaved.value.has(id)) toast(t('shell.saveFailed'));
  };
  if (!store.lasting || unsaved) {
    return (
      <Notice kind="problem" title={t('shell.saveFailed')}>
        <p>{unsaved ? t('shell.saveFailedBody', { reason: unsaved.reason }) : t('shell.notStored')}</p>
        <div class="row">
          {saveButton}
          {store.lasting && (
            <Button kind="quiet" onClick={() => void saveAgain()}>
              {t('shell.saveAgain')}
            </Button>
          )}
        </div>
      </Notice>
    );
  }
  if (differences > 0) {
    return (
      <Notice>
        <p>{t('shell.differences', { count: differences })}</p>
        <div class="row">
          <ButtonLink href={href({ name: 'project', id, place: 'differences' })}>{t('shell.differencesOpen')}</ButtonLink>
        </div>
      </Notice>
    );
  }
  if (example) {
    if (exampleSeen.value) return null;
    return (
      <Notice onClose={() => (exampleSeen.value = true)}>
        <p>{t('shell.invented')}</p>
      </Notice>
    );
  }
  // Not where words are answered one after the other: there it would push the word off a small screen.
  if (texts > 0 && !reminded.value && place !== 'words') {
    const close = () => {
      reminded.value = true;
      try {
        localStorage.setItem(REMINDED, '1');
      } catch {
        // Then it is said once more at the next visit.
      }
    };
    return (
      <Notice onClose={close}>
        <p>{t('shell.saveReminder')}</p>
        <div class="row">{saveButton}</div>
      </Notice>
    );
  }
  return null;
}
