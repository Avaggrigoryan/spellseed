import { t } from './i18n/index.ts';
import { route } from './router.ts';
import { Front } from './screens/front/Front.tsx';
import { lazyScreen } from './screens/lazy.tsx';
import { Toasts } from './ui/index.ts';

const NewProject = lazyScreen(async () => (await import('./screens/new/NewProject.tsx')).NewProject);
const Project = lazyScreen(async () => (await import('./screens/project/Project.tsx')).Project);
const Repair = lazyScreen(async () => (await import('./screens/repair/Repair.tsx')).Repair);
const About = lazyScreen(async () => (await import('./screens/about/About.tsx')).About);
const Kit = lazyScreen(async () => (await import('./screens/kit/Kit.tsx')).Kit);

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
      <Screen />
      <Toasts />
    </>
  );
}
