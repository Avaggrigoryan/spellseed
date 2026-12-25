import { fileURLToPath } from 'node:url';
import { defineConfig } from '@playwright/test';
import base from '../../playwright.config.ts';

/**
 * Tests apps/web/dist as a website: at the top of an address, with the headers of vercel.json, or of netlify.toml with
 * SITE=netlify. Build it first.
 *
 *     npm run build:site && npm run e2e:site
 *
 * With an address, it looks at the website that is there already:
 *
 *     SITE=https://somebody.github.io/spellseed/ npm run e2e:site
 */
const HOST = process.env.SITE ?? 'vercel';
const LIVE = /^https?:/.test(HOST) ? HOST.replace(/\/*$/, '/') : null;
const PORT = Number(process.env.E2E_PORT ?? 4317);
const ROOT = fileURLToPath(new URL('../..', import.meta.url));

export default defineConfig({
  ...base,
  testDir: ROOT,
  testMatch: LIVE ? 'scripts/site/live.spec.ts' : ['e2e/front.spec.ts', 'e2e/project.spec.ts', 'e2e/try.spec.ts', 'scripts/site/*.spec.ts'],
  outputDir: `${ROOT}/node_modules/.cache/playwright-site-${PORT}`,
  // GitHub knows the address of the source code when it builds the website. Only the website itself has to lead there.
  grepInvert: LIVE ? undefined : /when its address is not known|leads to its source code/,
  use: { ...base.use, baseURL: LIVE ?? `http://127.0.0.1:${PORT}/`, built: 'apps/web/dist' },
  webServer: LIVE ? undefined : {
    command: `node scripts/site/serve.mjs ${HOST} ${PORT}`,
    cwd: ROOT,
    url: `http://127.0.0.1:${PORT}/`,
    reuseExistingServer: false,
  },
});
