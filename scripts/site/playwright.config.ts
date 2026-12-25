import { fileURLToPath } from 'node:url';
import { defineConfig } from '@playwright/test';
import base from '../../playwright.config.ts';

/**
 * Tests apps/web/dist as a website: at the top of an address, with the headers of vercel.json, or of netlify.toml with
 * SITE=netlify. Build it first.
 *
 *     npm run build:site && npm run e2e:site
 */
const HOST = process.env.SITE ?? 'vercel';
const PORT = Number(process.env.E2E_PORT ?? 4317);
const ROOT = fileURLToPath(new URL('../..', import.meta.url));

export default defineConfig({
  ...base,
  testDir: ROOT,
  testMatch: ['e2e/front.spec.ts', 'e2e/project.spec.ts', 'e2e/offline.spec.ts', 'e2e/try.spec.ts', 'scripts/site/headers.spec.ts'],
  outputDir: `${ROOT}/node_modules/.cache/playwright-site-${PORT}`,
  use: { ...base.use, baseURL: `http://127.0.0.1:${PORT}/` },
  webServer: {
    command: `node scripts/site/serve.mjs ${HOST} ${PORT}`,
    cwd: ROOT,
    url: `http://127.0.0.1:${PORT}/`,
    reuseExistingServer: false,
  },
});
