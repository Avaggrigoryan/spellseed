import { defineConfig } from 'vite';
import { serviceWorker } from './build/service-worker.ts';
import { allowDevStyles, layerOrder } from './build/styles.ts';
import { translatedShares } from './build/translated.ts';

export default defineConfig({
  // Relative, so the built folder works anywhere: a sub-folder, GitHub Pages, `spellseed app`.
  base: './',
  plugins: [layerOrder(), allowDevStyles(), serviceWorker()],
  define: { 'import.meta.env.TRANSLATED': JSON.stringify(translatedShares()) },
  build: {
    // The last versions for Windows 7 and 8, and iPhones from 2017 on. Firefox needs 125 for Intl.Segmenter.
    target: ['chrome109', 'edge109', 'firefox125', 'safari16.4'],
    // No links that ask for scripts ahead. When such a file does not arrive, Safari remembers that, does not ask for it again
    // after the page is reloaded, and the page stays empty. On a bad line that is worse than waiting a moment longer once.
    modulePreload: false,
  },
  worker: { format: 'es' },
});
