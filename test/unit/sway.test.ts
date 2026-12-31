import { describe, expect, it } from 'vitest'
import { createLine } from '../../src/effects/line'
import { createSway, SWAY_CONTROLS, swayDefault, type SwayParams } from '../../src/effects/sway'
import { RATE } from './voice'

const BLOCK = 128
const DEFAULTS = Object.fromEntries(SWAY_CONTROLS.map((name) => [name, swayDefault(name)])) as SwayParams
type Settings = Partial<SwayParams>
const run = (input: Float32Array, settings: Settings | ((time: number) => Settings), from = 0) => {
  const play = createSway(RATE, createLine)
  const output = [0, 1].map(() => new Float32Array(input.length))
  for (let i = 0; i < input.length; i += BLOCK) {
    const now = typeof settings === 'function' ? settings(i / RATE) : settings
    const part = (x: Float32Array) => x.subarray(i, i + BLOCK)
    play([part(input)], output.map(part), { ...DEFAULTS, ...now }, from + i)
  }
  return output
}
const sound = (seconds: number, fn: (time: number) => number) =>
  Float32Array.from({ length: Math.floor((seconds * RATE) / BLOCK) * BLOCK }, (_, i) => fn(i / RATE))
const sine = (seconds: number, hz = 1000) => sound(seconds, (t) => 0.5 * Math.sin(2 * Math.PI * hz * t))
// the pitch of every 10 periods of a sine, in cents from what it was, once it is steady
const cents = (x: Float32Array, hz = 1000) => {
  const zeros = [...x].flatMap((v, i) => (i && x[i - 1] <= 0 && v > 0 ? [i - v / (v - x[i - 1])] : []))
  const tenth = zeros.filter((_, i) => i % 10 === 0)
  return tenth
    .slice(1)
    .map((at, i) => 1200 * Math.log2((10 * RATE) / (at - tenth[i]) / hz))
    .slice(10)
}
const most = (x: number[]) => Math.max(...x.map(Math.abs))
const loudness = (x: Float32Array) => Math.sqrt(x.reduce((sum, v) => sum + v * v, 0) / x.length)
const steepest = (x: Float32Array) => x.reduce((max, v, i) => (i ? Math.max(max, Math.abs(v - x[i - 1])) : 0), 0)

describe('sway', () => {
  it('passes the sound as it is at 0', () => {
    const input = sine(0.1)
    expect(run(input, { sway: 0 })).toEqual([input, input])
  })

  it('bends the pitch as far as its depth, whatever the rate', () => {
    for (const [swayrate, swaydepth] of [
      [0.5, 8],
      [2, 30],
      [6, 30],
      [6, 100],
    ]) {
      const bent = cents(run(sine(3), { sway: 1, swayrate, swaydepth })[0])
      expect(Math.max(...bent) / swaydepth).toBeCloseTo(1, 0.8)
      expect(Math.min(...bent) / swaydepth).toBeCloseTo(-1, 0.8)
    }
  })

  it('stays out of tune when it is slow, and glides when it is fast', () => {
    // how much of the time it is about as far as it gets
    const far = (swayrate: number) => {
      const bent = cents(run(sine(4), { sway: 1, swayrate, swaydepth: 20 })[0])
      return bent.filter((x) => Math.abs(x) > 0.8 * most(bent)).length / bent.length
    }
    expect(far(0.5)).toBeGreaterThan(0.9)
    expect(far(5)).toBeLessThan(0.55)
  })

  it('moves the sides in opposite directions, or together without width', () => {
    const [left, right] = run(sine(3), { sway: 1 }).map((x) => cents(x))
    expect(most(left.map((x, i) => x + (right[i] ?? -x)).slice(0, 80))).toBeLessThan(1)
    const together = run(sine(1), { sway: 1, swaywidth: 0 })
    expect(together[0]).toEqual(together[1])
  })

  it('is about as loud at any amount', () => {
    let seed = 1
    let low = 0 // noise with less highs, more as music has
    const input = sound(4, () => {
      seed = (seed * 16807) % 2147483647
      return (low += 0.3 * (seed / 2147483647 - 0.5 - low))
    })
    for (const amount of [0.25, 0.5, 0.75, 1]) {
      const [left] = run(input, { sway: amount })
      expect(loudness(left) / loudness(input)).toBeGreaterThan(0.8)
      expect(loudness(left) / loudness(input)).toBeLessThan(1.25)
    }
  })

  it('does not click as it comes, goes and changes', () => {
    const input = sine(2, 200)
    const [output] = run(input, (time) => ({
      sway: time > 0.3 && time < 1.7 ? 0.5 : 0,
      swayrate: time > 0.8 ? 8 : 0.1,
      swaydepth: time > 1.2 ? 0 : 100,
    }))
    expect(steepest(output)).toBeLessThan(2 * steepest(input))
    expect(output.subarray(1.9 * RATE)).toEqual(input.subarray(1.9 * RATE))
  })

  it('goes by the clock, so that tracks that start at other times move together', () => {
    const input = sound(2, () => 0)
    input.forEach((_, i) => (input[i] = Math.sin((2 * Math.PI * 1000 * i) / RATE))) // the same phase each second
    const [first] = run(input, { sway: 1 })
    const [second] = run(input, { sway: 1 }, RATE - (RATE % BLOCK))
    const at = RATE - (RATE % BLOCK)
    const [a, b] = [cents(first.subarray(at)), cents(second)]
    expect(most(a.slice(0, 60).map((x, i) => x - b[i]))).toBeLessThan(1)
  })
})
