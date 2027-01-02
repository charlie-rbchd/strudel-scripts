import { beforeEach } from 'vitest'

// The same random numbers in every run, such as those of noise, so that no test fails by bad luck once in a while
beforeEach(() => {
  let seed = 1
  Math.random = () => (seed = (seed * 48271) % 2147483647) / 2147483647
})
