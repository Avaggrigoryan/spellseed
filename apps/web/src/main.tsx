import './styles/tokens.css';
import './styles/base.css';
import { render } from 'preact';
import { App } from './app.tsx';
import { preferredLanguage, setLanguage, t } from './i18n/index.ts';
import { startOffline } from './offline.ts';
import { startRouter } from './router.ts';
import { keepPresses, ScreenMessage } from './ui/index.ts';

startRouter();
keepPresses();
// The interface may start in English when the texts of another language do not arrive.
await setLanguage(preferredLanguage()).catch(() => undefined);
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
