import { defineConfig, devices } from '@playwright/test';
import type { Options } from './e2e/support.ts';

/** With E2E_PORT set, several people or programs can test on one computer: each gets a build and a port of its own. */
const PORT = Number(process.env.E2E_PORT ?? 4317);
const BUILT = process.env.E2E_PORT ? `node_modules/.cache/e2e-${PORT}` : 'apps/web/dist';
/** E2E_BROWSER=firefox or webkit runs the same tests in another browser. Safari is made from WebKit. */
const BROWSERS = { chromium: 'Desktop Chrome', firefox: 'Desktop Firefox', webkit: 'Desktop Safari' };
const DEVICE = BROWSERS[(process.env.E2E_BROWSER || 'chromium') as keyof typeof BROWSERS];
if (!DEVICE) throw new Error(`E2E_BROWSER has to be one of ${Object.keys(BROWSERS).join(', ')}`);
/** E2E_PROGRAM=/path/to/chrome runs them in another version of that browser, such as the oldest one that we promise. */
const PROGRAM = process.env.E2E_PROGRAM || undefined;
/** Below a folder, as on GitHub Pages: an absolute path that slipped in would show at once. */
const FOLDER = '/some/folder/';

export default defineConfig<Options>({
  testDir: 'e2e',
  outputDir: `node_modules/.cache/playwright-${PORT}`,
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  workers: 2,
  // Twice as long as usual, for slow computers. Only a test that fails takes that long.
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: {
    baseURL: `http://localhost:${PORT}${FOLDER}`,
    built: BUILT,
    ...devices[DEVICE],
    launchOptions: {
      executablePath: PROGRAM,
      // Chromium on Linux gives up on file names with accents where the system is set to no language at all, as in many containers.
      env: { ...process.env, LC_ALL: 'C.UTF-8' } as Record<string, string>,
      // Many tests run in one browser, and Firefox lays a list of what an earlier one has typed over the button that the next one presses.
      firefoxUserPrefs: { 'browser.formfill.enable': false },
    },
    locale: 'en-US',
    trace: 'off',
  },
  webServer: {
    command: `npx vite build --outDir ../../${BUILT} --emptyOutDir && npx vite preview --outDir ../../${BUILT} --base ${FOLDER} --port ${PORT} --strictPort`,
    cwd: 'apps/web',
    url: `http://localhost:${PORT}${FOLDER}`,
    reuseExistingServer: !process.env.CI,
  },
});
