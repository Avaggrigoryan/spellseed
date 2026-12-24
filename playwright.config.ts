import { defineConfig, devices } from '@playwright/test';

const PORT = 4317;
/** Below a folder, as on GitHub Pages: an absolute path that slipped in would show at once. */
const FOLDER = '/some/folder/';

export default defineConfig({
  testDir: 'e2e',
  outputDir: 'node_modules/.cache/playwright',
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
    command: `npm run build && npx vite preview --base ${FOLDER} --port ${PORT} --strictPort`,
    cwd: 'apps/web',
    url: `http://localhost:${PORT}${FOLDER}`,
    reuseExistingServer: !process.env.CI,
  },
});
