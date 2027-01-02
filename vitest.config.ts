import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['test/unit/**/*.test.ts'],
    setupFiles: ['test/unit/setup.ts'],
    testTimeout: 30000, // some work through many seconds of sound, which takes a CI runner a while
    environment: 'jsdom',
    environmentOptions: { jsdom: { url: 'http://localhost/' } }, // localStorage needs an origin
  },
})
