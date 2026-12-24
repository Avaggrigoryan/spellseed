import './styles/tokens.css';
import './styles/base.css';
import { render } from 'preact';
import { App } from './app.tsx';
import { preferredLanguage, setLanguage } from './i18n/index.ts';
import { startOffline } from './offline.ts';
import { startRouter } from './router.ts';

startRouter();
// The interface may start in English when the texts of another language do not arrive.
await setLanguage(preferredLanguage()).catch(() => undefined);
const root = document.getElementById('app')!;
root.textContent = '';
render(<App />, root);
void startOffline();
