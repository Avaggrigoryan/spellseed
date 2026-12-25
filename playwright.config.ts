import { defineConfig, devices } from '@playwright/test';

/** With E2E_PORT set, several people or programs can test on one computer: each gets a build and a port of its own. */
const PORT = Number(process.env.E2E_PORT ?? 4317);
const OUT = process.env.E2E_PORT ? `--outDir ../../node_modules/.cache/e2e-${PORT} --emptyOutDir` : '';
/** E2E_BROWSER=firefox or webkit runs the same tests in another browser. Safari is made from WebKit. */
const BROWSERS = { chromium: 'Desktop Chrome', firefox: 'Desktop Firefox', webkit: 'Desktop Safari' };
const DEVICE = BROWSERS[(process.env.E2E_BROWSER || 'chromium') as keyof typeof BROWSERS];
if (!DEVICE) throw new Error(`E2E_BROWSER has to be one of ${Object.keys(BROWSERS).join(', ')}`);
/** Below a folder, as on GitHub Pages: an absolute path that slipped in would show at once. */
const FOLDER = '/some/folder/';

export default defineConfig({
  testDir: 'e2e',
  outputDir: `node_modules/.cache/playwright-${PORT}`,
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  workers: 2,
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: {
    baseURL: `http://localhost:${PORT}${FOLDER}`,
    ...devices[DEVICE],
    locale: 'en-US',
    trace: 'off',
  },
  webServer: {
    command: `npx vite build ${OUT} && npx vite preview ${OUT.replace('--emptyOutDir', '')} --base ${FOLDER} --port ${PORT} --strictPort`,
    cwd: 'apps/web',
    url: `http://localhost:${PORT}${FOLDER}`,
    reuseExistingServer: !process.env.CI,
  },
});
