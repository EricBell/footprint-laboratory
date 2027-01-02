/** The screenshot test (chunk 23): `npm run test:screen`. */
import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  // One baseline, made on Linux: other systems draw text differently.
  snapshotPathTemplate: '{testDir}/baseline/{arg}{ext}',
  // The clock is faked, but the worker still needs real time to make a session.
  timeout: 90_000,
  expect: { toHaveScreenshot: { maxDiffPixelRatio: 0.01 } },
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: 'http://localhost:4173',
    viewport: { width: 1440, height: 900 },
    timezoneId: 'America/New_York',
    locale: 'en-US',
  },
  webServer: {
    command: 'npx vite build && npx vite preview --port 4173 --strictPort',
    url: 'http://localhost:4173',
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
