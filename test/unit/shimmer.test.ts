import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as parts from '../../src/effects/grain-parts'
import { createShimmer, SHIMMER_CONTROLS, shimmerDefault, type ShimmerControl } from '../../src/effects/shimmer'
import { RATE } from './voice'

const BLOCK = 128
type Settings = Partial<Record<ShimmerControl, number>>
const DEFAULTS = Object.fromEntries(SHIMMER_CONTROLS.map((name) => [name, shimmerDefault(name)])) as Required<Settings>
const run = (input: Float32Array, settings: Settings | ((time: number) => Settings)) => {
  const play = createShimmer(RATE, parts)
  const output = [0, 1].map(() => new Float32Array(input.length))
  for (let i = 0; i < input.length; i += BLOCK) {
    const now = typeof settings === 'function' ? settings(i / RATE) : settings
    const part = (x: Float32Array) => x.subarray(i, i + BLOCK)
    play([part(input)], output.map(part), { ...DEFAULTS, ...now })
  }
  return output[0]
}
const sound = (seconds: number, fn: (time: number) => number) =>
  Float32Array.from({ length: Math.floor((seconds * RATE) / BLOCK) * BLOCK }, (_, i) => fn(i / RATE))
const sine = (seconds: number, hz: number, until = Infinity) =>
  sound(seconds, (t) => (t < until ? 0.3 * Math.sin(2 * Math.PI * hz * t) : 0))
const between = (x: Float32Array, from: number, to: number) => x.subarray(from * RATE, to * RATE)
const rms = (x: Float32Array) => Math.sqrt(x.reduce((sum, v) => sum + v * v, 0) / x.length)
const peak = (x: Float32Array) => x.reduce((max, v) => Math.max(max, Math.abs(v)), 0)
// how much there is of a frequency, in pieces, as its phase wanders
const level = (x: Float32Array, hz: number) => {
  const size = RATE / 10
  let sum = 0
  for (let from = 0; from + size <= x.length; from += size) {
    let [re, im] = [0, 0]
    for (let i = 0; i < size; i++) {
      const window = 1 - Math.cos((2 * Math.PI * i) / size)
      re += window * x[from + i] * Math.cos((2 * Math.PI * hz * i) / RATE)
      im += window * x[from + i] * Math.sin((2 * Math.PI * hz * i) / RATE)
    }
    sum += Math.hypot(re, im) / size
  }
  return sum / Math.floor(x.length / size)
}

describe('the shimmer', () => {
  beforeEach(() => {
    let seed = 1
    vi.spyOn(Math, 'random').mockImplementation(() => (seed = (seed * 16807) % 2147483647) / 2147483647)
  })
  afterEach(() => vi.restoreAllMocks())

  it('passes the sound as it is at 0', () => {
    const input = sine(1, 440)
    expect(run(input, { shimmer: 0 })).toEqual(input)
  })

  it('climbs by the pitch, and is a plain reverb without feedback', () => {
    const input = sine(4, 220, 1)
    const climbed = (settings: Settings, hz: number) => {
      const tail = between(run(input, { shimmer: 1, ...settings }), 1.5, 3)
      return level(tail, hz) / level(tail, 220)
    }
    expect(climbed({}, 440)).toBeGreaterThan(0.5)
    expect(climbed({ shimmerfeedback: 0.8 }, 880)).toBeGreaterThan(0.5)
    expect(climbed({ shimmerpitch: 7 }, 220 * 2 ** (7 / 12))).toBeGreaterThan(0.5)
    expect(climbed({ shimmerpitch: -12 }, 110)).toBeGreaterThan(0.5)
    expect(climbed({ shimmerfeedback: 0 }, 440)).toBeLessThan(0.05)
  })

  it('is about as loud as the sound, whatever its size and feedback', () => {
    // notes, as a single tone can fall between those that the reverb favors
    const input = sound(12, (t) => {
      const hz = 110 * 2 ** ([0, 3, 7, 10, 12, 5][Math.floor(t * 4) % 6] / 12)
      return 0.1 * (Math.sin(2 * Math.PI * hz * t) + Math.sin(4 * Math.PI * hz * t) + Math.sin(6 * Math.PI * hz * t))
    })
    for (const shimmersize of [0, 0.7, 1])
      for (const shimmerfeedback of [0, 0.5, 0.8]) {
        const output = run(input, { shimmer: 1, shimmersize, shimmerfeedback })
        const louder = 20 * Math.log10(rms(between(output, 5, 12)) / rms(between(input, 5, 12)))
        expect(Math.abs(louder)).toBeLessThan(4.5)
      }
  })

  it('lasts longer the larger it is, and always dies away', () => {
    const input = sine(30, 220, 2)
    const left = (settings: Settings, from: number) => {
      const output = run(input, { shimmer: 1, ...settings })
      expect(peak(output)).toBeLessThan(1)
      return rms(between(output, from, from + 1)) / rms(between(output, 1, 2))
    }
    expect(left({ shimmersize: 1 }, 4)).toBeGreaterThan(5 * left({ shimmersize: 0.3 }, 4))
    for (const shimmerpitch of [-12, 0, 12])
      expect(left({ shimmersize: 1, shimmerfeedback: 1, shimmerpitch }, 28)).toBeLessThan(0.1)
  })

  it('rings out with the settings it had when it is turned off', () => {
    const input = sine(4, 220, 1)
    const output = run(input, (t) => (t < 1 ? { shimmer: 1, shimmerfeedback: 0 } : { shimmer: 0 }))
    const tail = between(output, 1.5, 2.5)
    expect(level(tail, 220)).toBeGreaterThan(0.005)
    expect(level(tail, 440)).toBeLessThan(0.05 * level(tail, 220))
  })
})
