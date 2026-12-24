import { defineConfig } from '@playwright/test'

const url = 'http://localhost:4329/'

export default defineConfig({
  testDir: 'test/integration',
  outputDir: 'test-results',
  fullyParallel: true,
  workers: 3, // the tests play audio in real time, so don't starve them
  forbidOnly: !!process.env.CI,
  timeout: 30_000,
  use: {
    baseURL: url,
    viewport: { width: 1400, height: 900 },
    serviceWorkers: 'block',
    trace: 'retain-on-failure',
    launchOptions: { args: ['--autoplay-policy=no-user-gesture-required'] },
  },
  webServer: {
    command: 'node scripts/strudel.mjs',
    url,
    timeout: 5 * 60_000, // the first run builds Strudel
    reuseExistingServer: !process.env.CI,
  },
})
