import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  outputDir: './test-results',
  timeout: 120_000,
  expect: { timeout: 12_000 },
  workers: 1,
  use: {
    baseURL: process.env.AIWMC_E2E_URL,
    browserName: 'chromium',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    launchOptions: {
      executablePath: process.env.AIWMC_CHROMIUM_PATH || undefined,
      args: ['--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows'],
    },
  },
});
