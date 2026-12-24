import { defineConfig, devices } from '@playwright/test';

/** With E2E_PORT set, several people or programs can test on one computer: each gets a build and a port of its own. */
const PORT = Number(process.env.E2E_PORT ?? 4317);
const OUT = process.env.E2E_PORT ? `--outDir ../../node_modules/.cache/e2e-${PORT} --emptyOutDir` : '';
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
    ...devices['Desktop Chrome'],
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
