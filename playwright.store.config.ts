import { defineConfig } from '@playwright/test';

// The store pictures (`pnpm store:shots`). No trace, video or failure picture:
// a trace would keep the map requests, token and all.
export default defineConfig({
  testDir: 'e2e/web',
  testMatch: 'store-screenshots.spec.ts',
  expect: { timeout: 30_000 },
  workers: 1,
  retries: 0,
  reporter: [['list']],
  outputDir: 'test-results/store',
  use: { actionTimeout: 30_000, trace: 'off', screenshot: 'off', video: 'off' },
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }],
});
