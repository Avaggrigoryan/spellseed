import { useEffect, useErrorBoundary, useLayoutEffect, useState } from 'preact/hooks';
import { t } from './i18n/index.ts';
import { route } from './router.ts';
import { Front } from './screens/front/Front.tsx';
import { lazyScreen } from './screens/lazy.tsx';
import { saveAsFile } from './state/files.ts';
import { store } from './state/index.ts';
import { askBeforeClosing, Button, keepFocus, ScreenMessage, Toasts } from './ui/index.ts';

const NewProject = lazyScreen(async () => (await import('./screens/new/NewProject.tsx')).NewProject);
const Project = lazyScreen(async () => (await import('./screens/project/Project.tsx')).Project);
const Repair = lazyScreen(async () => (await import('./screens/repair/Repair.tsx')).Repair);
const About = lazyScreen(async () => (await import('./screens/about/About.tsx')).About);
const Kit = lazyScreen(async () => (await import('./screens/kit/Kit.tsx')).Kit);

/** The browser asks before it closes the page while something would be lost, whichever screen is open. */
function useUnloadGuard(): void {
  useLayoutEffect(() => {
    const guard = (event: BeforeUnloadEvent) => {
      if (store.wouldLose.value) askBeforeClosing(event);
    };
    addEventListener('beforeunload', guard);
    return () => removeEventListener('beforeunload', guard);
  }, []);
}

/** A mistake in one screen must not leave half of it standing without a word. */
function Crash({ error }: { error: unknown }) {
  // Asked at once: leaving the screen that failed closes its project.
  const [unsaved] = useState(() => {
    const project = store.project.peek();
    const isStored = store.lasting && store.saveState.peek().state === 'saved';
    return project && !isStored ? [project] : [...store.unsaved.peek().values()].map((entry) => entry.project);
  });
  return (
    <ScreenMessage title={t('common.crashedTitle')}>
      <p>{t('common.crashedBody', { reason: error instanceof Error ? error.message : String(error) })}</p>
      {unsaved.length > 0 && <p>{t('common.crashedUnsaved')}</p>}
      {unsaved.map((project, index) => (
        <Button key={index} onClick={() => void saveAsFile(project)}>
          {t('shell.menuSave')}
        </Button>
      ))}
      <Button kind="primary" onClick={() => location.reload()}>
        {t('common.reload')}
      </Button>
    </ScreenMessage>
  );
}

function Screen() {
  const at = route.value;
  switch (at.name) {
    case 'front':
    case 'new':
      // One shape for both, so that the page behind the dialog stays as it is when it opens.
      return (
        <>
          <Front />
          {at.name === 'new' && <NewProject />}
        </>
      );
    case 'project':
      return <Project id={at.id} place={at.place} />;
    case 'repair':
      return <Repair />;
    case 'about':
      return <About />;
    case 'kit':
      return <Kit />;
  }
}

export function App() {
  useUnloadGuard();
  useLayoutEffect(keepFocus, []);
  const [error, forget] = useErrorBoundary();
  // Another address is another screen, and that one may work.
  useEffect(() => {
    if (error !== undefined) forget();
  }, [route.value]);
  return (
    <>
      <a
        class="skip-link"
        href="#main"
        onClick={(event) => {
          // The address after # belongs to the router.
          event.preventDefault();
          document.getElementById('main')?.focus();
        }}
      >
        {t('common.skip')}
      </a>
      {error === undefined ? <Screen /> : <Crash error={error} />}
      <Toasts />
    </>
  );
}
