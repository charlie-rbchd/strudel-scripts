import { describe, expect, it } from 'vitest'
import {
  createPeaks,
  PEAKS_CONTROLS,
  peaksDefault,
  type PeaksControl,
  type PeaksParams,
  TYPES,
  typeOf,
} from '../../src/effects/peaks'
import { RATE } from './voice'

const BLOCK = 128
const DEFAULTS = Object.fromEntries(PEAKS_CONTROLS.map((name) => [name, peaksDefault(name)])) as Record<
  PeaksControl,
  number
>
type Settings = Partial<PeaksParams>
const run = (input: Float32Array, settings: Settings | ((time: number) => Settings)) => {
  const play = createPeaks(RATE)
  const output = [0, 1].map(() => new Float32Array(input.length))
  for (let i = 0; i < input.length; i += BLOCK) {
    const now = typeof settings === 'function' ? settings(i / RATE) : settings
    const part = (x: Float32Array) => x.subarray(i, i + BLOCK)
    play([part(input)], output.map(part), { ...DEFAULTS, peaks: 1, type: 0, ...now })
  }
  return output
}
const LENGTH = Math.floor(RATE / 2 / BLOCK) * BLOCK
const sine = (hz: number, level = 0.02) =>
  Float32Array.from({ length: LENGTH }, (_, i) => level * Math.sin((2 * Math.PI * hz * i) / RATE))
const peak = (x: Float32Array) => x.reduce((max, v) => Math.max(max, Math.abs(v)), 0)
// how much of a frequency gets through, once it is steady
const through = (hz: number, settings: Settings, side = 0) =>
  peak(run(sine(hz), settings)[side].subarray(LENGTH / 2)) / 0.02
const [BP, LP, HP, SMILE] = [0, 1, 2, 3]

describe('peaks', () => {
  it('passes the sound as it is at 0', () => {
    const input = sine(300)
    expect(run(input, { peaks: 0 })).toEqual([input, input])
  })

  // peaks at 400 and 1600
  it.each([
    ['bp', BP, false, false],
    ['lp', LP, true, false],
    ['hp', HP, false, true],
    ['smile', SMILE, true, true],
  ] as const)('has two peaks as %s, and lets through what it should', (_, type, lows, highs) => {
    const at = (hz: number) => through(hz, { type, peaksspread: 2, peaksq: 0.7 })
    const [low, first, middle, second, high] = [60, 400, 800, 1600, 10000].map(at)
    expect(Math.min(first, second)).toBeGreaterThan(3 * middle)
    expect(first / second).toBeGreaterThan(0.7)
    expect(first / second).toBeLessThan(1.4)
    expect(low > middle / 2).toBe(lows)
    expect(high > middle / 2).toBe(highs)
  })

  it('moves by what a modulator adds, in Hz and in octaves', () => {
    const settings = { peaksspread: 0, peaksq: 0.7 }
    const moved = through(1600, { ...settings, peaksfreqby: new Float32Array(BLOCK).fill(800) })
    expect(moved).toBeCloseTo(through(1600, { ...settings, peaksfreq: 1600 }), 5)
    const apart = through(1600, { ...settings, peaksspreadby: [2] })
    expect(apart).toBeCloseTo(through(1600, { ...settings, peaksspread: 2 }), 5)
  })

  it('makes a single peak without spread', () => {
    const settings = { peaksspread: 0, peaksq: 0.7 }
    expect(through(800, settings)).toBeGreaterThan(3 * Math.max(through(400, settings), through(1600, settings)))
  })

  it('has the peaks closer on the left and further on the right with width', () => {
    const sides = (hz: number, peakswidth: number) =>
      [0, 1].map((side) => through(hz, { peaksspread: 2, peaksq: 0.7, peakswidth }, side))
    expect(sides(400, 0)[0]).toBe(sides(400, 0)[1])
    const [near, far] = [sides(800 / 2 ** 0.5, 0.5), sides(800 / 2 ** 1.5, 0.5)]
    expect(near[0]).toBeGreaterThan(2 * near[1])
    expect(far[1]).toBeGreaterThan(2 * far[0])
  })

  it('says an i where the peaks of an i are', () => {
    const at = (hz: number) => through(hz, { peaksfreq: 707, peaksspread: 2.78, peaksq: 0.7 })
    expect(Math.min(at(270), at(1850))).toBeGreaterThan(3 * at(707))
  })

  it('stays in bounds, and does not click as its settings jump', () => {
    for (const type of [BP, LP, HP, SMILE])
      expect(peak(run(sine(800, 1), { type, peaksspread: 0, peaksq: 1 })[0])).toBeLessThanOrEqual(1)
    const steps = (x: Float32Array) => x.reduce((max, v, i) => Math.max(max, Math.abs(v - (x[i - 1] ?? 0))), 0)
    const still = Math.max(...[BP, LP, HP, SMILE].map((type) => steps(run(sine(300), { type })[0])))
    const jumps = (time: number) => ({ type: Math.floor(time * 20) % 4, peaksfreq: time < 0.3 ? 800 : 300 })
    expect(steps(run(sine(300), jumps)[0])).toBeLessThan(5 * still)
  })

  it('takes the first type when it does not know one', () => {
    expect(TYPES.map((peakstype) => typeOf({ peakstype }).type)).toEqual([0, 1, 2, 3])
    expect([typeOf({}).type, typeOf({ peakstype: 'x' }).type]).toEqual([0, 0])
  })
})
