import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['packages/*/test/**/*.test.ts', 'apps/*/test/**/*.test.ts', 'bench/test/**/*.test.ts'],
    // The slowest needs about 9 seconds on Linux, and more than 20 on the Windows computers of GitHub.
    testTimeout: 60_000,
  },
});
