import './styles/tokens.css';
import './styles/base.css';
import { render } from 'preact';
import { App } from './app.tsx';
import { preferredLanguage, setLanguage, t } from './i18n/index.ts';
import { startOffline } from './offline.ts';
import { route, startRouter } from './router.ts';
import { store } from './state/index.ts';
import { loadFirstLetters, soon } from './typeface.ts';
import { keepPresses, ScreenMessage } from './ui/index.ts';

startRouter();
keepPresses();
await Promise.all([
  // The interface may start in English when the texts of another language do not arrive.
  setLanguage(preferredLanguage()).catch(() => undefined),
  // They stand at the top of the front page, and would push away everything else when they came after it.
  ['front', 'new'].includes(route.value.name) && soon(store.refreshList()),
  loadFirstLetters(),
]);
const root = document.getElementById('app')!;
root.textContent = '';
if (isCapable()) {
  render(<App />, root);
  // Nobody waits for it here, but it is there when somebody goes to the front page.
  if (!store.list.value) void store.refreshList();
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
