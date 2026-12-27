import { describe, expect, it } from 'vitest'
import { createLimiter } from '../../src/master/limiter'
import { RATE } from './voice'

const BLOCK = 128
const DELAY = Math.round(0.002 * RATE) - 1
const limited = (input: Float32Array[], ceiling: number | ((block: number) => number)) => {
  const limit = createLimiter(RATE)
  const output = input.map((channel) => new Float32Array(channel.length))
  for (let i = 0; i + BLOCK <= input[0].length; i += BLOCK) {
    const part = (channel: Float32Array) => channel.subarray(i, i + BLOCK)
    limit(input.map(part), output.map(part), typeof ceiling === 'number' ? ceiling : ceiling(i / BLOCK))
  }
  return output
}
const peak = (x: Float32Array) => x.reduce((max, v) => Math.max(max, Math.abs(v)), 0)
const sound = (fn: (i: number) => number) => Float32Array.from({ length: BLOCK * 200 }, (_, i) => fn(i))
const sine = (level: number, hz = 200) => sound((i) => level * Math.sin((2 * Math.PI * hz * i) / RATE))
const db = (level: number) => 10 ** (level / 20) + 1e-6

describe('the limiter', () => {
  it('only delays what is below its ceiling', () => {
    const input = sine(0.8)
    const [output] = limited([input], -1)
    expect(output.subarray(DELAY)).toEqual(input.subarray(0, input.length - DELAY))
  })

  it('lets no peak through, however short or loud', () => {
    let seed = 1
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    const noise = sound(() => (random() * 2 - 1) * (random() < 0.01 ? 20 : 0.7))
    const click = sound((i) => (i === 5000 ? 10 : 0.5))
    const loud = sine(4, 50)
    for (const input of [noise, click, loud])
      for (const ceiling of [0, -1, -12]) {
        const top = peak(limited([input], ceiling)[0])
        expect(top).toBeLessThanOrEqual(db(ceiling))
        expect(top).toBeGreaterThan(db(ceiling) * 0.95)
      }
  })

  it('turns down before a peak and back up after it, without a jump', () => {
    const [output] = limited([sound((i) => (i === 5000 ? 10 : 0.5))], 0)
    let step = 0
    for (let i = DELAY + 1; i < output.length; i++)
      if (Math.abs(i - 5000 - DELAY) > 1) step = Math.max(step, Math.abs(output[i] - output[i - 1]))
    expect(step).toBeLessThan(0.01)
    expect(output[4990]).toBeCloseTo(0.5, 6)
    expect(output[5000 + DELAY + 1]).toBeLessThan(0.1)
    expect(output.at(-1)).toBeGreaterThan(0.45)
  })

  it('turns both channels down together, so that the sound stays in its place', () => {
    const [left, right] = limited([sine(2), sine(0.5)], 0)
    expect(peak(left)).toBeLessThanOrEqual(db(0))
    for (let i = 0; i < left.length; i += 97) expect(right[i]).toBeCloseTo(left[i] / 4, 5)
  })

  it('stays below the highest ceiling while that moves', () => {
    const [output] = limited([sine(3)], (block) => (block % 2 ? -3 : -9))
    expect(peak(output)).toBeLessThanOrEqual(db(-3))
  })

  it('goes on after a broken sample, and without an input', () => {
    const [output] = limited([sound((i) => (i === 100 ? NaN : i === 300 ? Infinity : 0.5))], 0)
    expect(output.at(-1)).toBeGreaterThan(0.45)
    const silent = [new Float32Array(BLOCK), new Float32Array(BLOCK)]
    createLimiter(RATE)([], silent, 0)
    expect(silent.map(peak)).toEqual([0, 0])
  })
})
