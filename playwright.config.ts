import { defineConfig } from '@playwright/test'

const url = 'http://localhost:4329/'

export default defineConfig({
  testDir: 'test/integration',
  outputDir: 'test-results',
  fullyParallel: true,
  // the tests play audio in real time, so don't starve them
  workers: process.env.CI ? 2 : 3,
  retries: process.env.CI ? 1 : 0,
  forbidOnly: !!process.env.CI,
  timeout: process.env.CI ? 60_000 : 30_000, // its machines are slower
  expect: { timeout: process.env.CI ? 15_000 : 5_000 },
  use: {
    baseURL: url,
    viewport: { width: 1400, height: 900 },
    serviceWorkers: 'block',
    trace: 'on-first-retry', // it takes as much of the processor as the test itself
    launchOptions: {
      args: [
        '--autoplay-policy=no-user-gesture-required',
        '--js-flags=--expose-gc', // lets a test ask for what is no longer used to be taken out of memory
        ...(process.platform === 'darwin' ? ['--use-angle=metal'] : []), // or hydra can't draw on a Mac
      ],
    },
  },
  webServer: {
    command: 'node scripts/strudel.mjs',
    url,
    timeout: 5 * 60_000, // the first run builds Strudel
    reuseExistingServer: !process.env.CI,
  },
})
