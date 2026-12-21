import { defineConfig } from '@playwright/test'
const baseURL = process.env.TEST_URL || 'http://127.0.0.1:4173/'
export default defineConfig({
  testDir: 'tests',
  testMatch: '**/*.spec.ts',
  timeout: 30000,
  workers: 1,
  retries: 0,
  reporter: 'list',
  use: {
    baseURL,
    channel: process.env.PW_CHANNEL ?? 'chrome',
    viewport: { width: 1366, height: 850 },
    actionTimeout: 5000,
    trace: 'retain-on-failure',
  },
  webServer: process.env.TEST_URL
    ? undefined
    : {
        command: 'npm run preview -- --port 4173 --strictPort',
        url: baseURL,
        reuseExistingServer: false,
      },
})
