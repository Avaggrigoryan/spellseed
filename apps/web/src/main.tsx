import './styles/tokens.css';
import './styles/base.css';
import { render } from 'preact';
import { App } from './app.tsx';
import { preferredLanguage, setLanguage, t } from './i18n/index.ts';
import { startOffline } from './offline.ts';
import { route, startRouter } from './router.ts';
import { store } from './state/index.ts';
import { keepPresses, ScreenMessage } from './ui/index.ts';

/** Nobody waits longer than this for what the page can come up without. */
const LONGEST_WAIT = 500;
const soon = (work: Promise<unknown>) => Promise.race([work.catch(() => undefined), new Promise((done) => setTimeout(done, LONGEST_WAIT))]);

startRouter();
keepPresses();
await Promise.all([
  // The interface may start in English when the texts of another language do not arrive.
  setLanguage(preferredLanguage()).catch(() => undefined),
  // Both would push away what is there already when they came after the page: the projects, because they stand at the top of the
  // front page, and the letters, because lines break elsewhere with those of another typeface.
  ['front', 'new'].includes(route.value.name) && soon(store.refreshList()),
  soon(Promise.all([400, 700].map((weight) => document.fonts.load(`${weight} 1em 'First Letters'`)))),
]);
const root = document.getElementById('app')!;
root.textContent = '';
if (isCapable()) {
  render(<App />, root);
  void startOffline();
} else {
  render(
    <ScreenMessage title={t('common.tooOldTitle')}>
      <p>{t('common.tooOldBody')}</p>
    </ScreenMessage>,
    root,
  );
}

/** Words cannot be found without the first, and nothing can be checked without the other two. */
function isCapable(): boolean {
  return 'Segmenter' in Intl && 'WebAssembly' in globalThis && 'Worker' in globalThis;
}
