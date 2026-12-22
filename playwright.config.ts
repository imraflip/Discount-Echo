import { defineConfig } from '@playwright/test';

/** Runs in the installed Google Chrome with a signed-in profile. No browser is downloaded. */
export default defineConfig({
  testDir: './e2e',
  timeout: 90_000,
  expect: { timeout: 20_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  outputDir: 'test-results',
  use: { actionTimeout: 10_000 },
});
