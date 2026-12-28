import { describe, expect, it } from 'vitest'
import { createStutter } from '../../src/effects/stutter'
import { createTapeStop } from '../../src/effects/tape-stop'
import { RATE } from './voice'

const BLOCK = 128
type Play = ReturnType<typeof createStutter>
// `seconds` is the setting, at a time in seconds
const run = (play: Play, input: Float32Array, seconds: (time: number) => number) => {
  const output = new Float32Array(input.length)
  for (let i = 0; i + BLOCK <= input.length; i += BLOCK)
    play([input.subarray(i, i + BLOCK)], [output.subarray(i, i + BLOCK)], seconds(i / RATE), i)
  return output
}
const sound = (seconds: number, fn: (time: number) => number) =>
  Float32Array.from({ length: Math.floor((seconds * RATE) / BLOCK) * BLOCK }, (_, i) => fn(i / RATE))
const sine = (seconds: number, hz = 440) => sound(seconds, (t) => 0.5 * Math.sin(2 * Math.PI * hz * t))
const peak = (x: Float32Array, from: number, to: number) =>
  x.subarray(Math.round(from * RATE), Math.round(to * RATE)).reduce((max, v) => Math.max(max, Math.abs(v)), 0)
const steepest = (x: Float32Array) => x.reduce((max, v, i) => (i ? Math.max(max, Math.abs(v - x[i - 1])) : 0), 0)

describe('the stutter', () => {
  // a click at 0.1 s, where it starts, and another one a little later
  const clicks = sound(6, (t) => (Math.abs(t - 0.1) < 0.5 / RATE ? 1 : Math.abs(t - 0.3) < 0.5 / RATE ? 0.5 : 0))
  const when = (x: Float32Array) => [...x].flatMap((v, i) => (Math.abs(v) > 0.4 ? [+(i / RATE).toFixed(4)] : []))

  it('repeats the first part in time, with its attack', () => {
    const output = run(createStutter(RATE, 0.1 * RATE), clicks.subarray(0, RATE), () => 0.125)
    expect(when(output)).toEqual([0.1, 0.225, 0.35, 0.475, 0.6, 0.725, 0.85, 0.975])
  })

  it('gets faster on the beat, and goes back to the sound', () => {
    const output = run(createStutter(RATE, 0.1 * RATE), clicks.subarray(0, RATE), (t) =>
      t < 0.349 ? 0.125 : t < 0.59 ? 0.0625 : 0,
    )
    expect(when(output)).toEqual([0.1, 0.225, 0.35, 0.4125, 0.475, 0.5375])
  })

  it('passes everything at 0, and starts when it is no longer that', () => {
    const input = sine(0.5)
    expect(run(createStutter(RATE, 0), input, () => 0)).toEqual(input)
    const output = run(createStutter(RATE, 0), clicks, (t) => (t < 0.099 ? 0 : 0.25))
    expect(when(output).slice(0, 5)).toEqual([0.1, 0.3, 0.3473, 0.5473, 0.5947].map((t) => expect.closeTo(t, 1)))
    expect(when(output).at(-1)).toBeGreaterThan(5.7) // for as long as it is held
  })

  it('does not click', () => {
    const output = run(createStutter(RATE, 0.1 * RATE), sine(2, 443), (t) => (t < 1 ? 0.09 : t < 1.5 ? 0.05 : 0))
    expect(steepest(output)).toBeLessThan(steepest(sine(1, 443)) * 1.3)
  })
})

describe('the tape stop', () => {
  // how often it crosses 0, as a frequency
  const pitch = (x: Float32Array, from: number, to: number) => {
    const part = x.subarray(from * RATE, to * RATE)
    return part.reduce((n, v, i) => n + (i && v > 0 && part[i - 1] <= 0 ? 1 : 0), 0) / (to - from)
  }

  it('gets lower and lower, and is silent once it stands still', () => {
    const output = run(createTapeStop(RATE, 0.5 * RATE), sine(3), () => 1)
    expect(output.subarray(0, 0.5 * RATE)).toEqual(sine(3).subarray(0, 0.5 * RATE))
    expect(pitch(output, 0.7, 0.8)).toBeCloseTo(440 * 0.75, -1.5)
    expect(pitch(output, 0.95, 1.05)).toBeCloseTo(440 * 0.5, -1.5)
    expect(pitch(output, 1.2, 1.3)).toBeCloseTo(440 * 0.25, -1.5)
    expect(peak(output, 1.51, 3)).toBe(0)
  })

  it('goes back to the sound, and can stop again', () => {
    const output = run(createTapeStop(RATE, 0), sine(3), (t) => (t < 0.5 || (t > 1.2 && t < 2) ? 0 : 0.5))
    expect(peak(output, 1.05, 1.19)).toBe(0)
    expect(output.subarray(1.25 * RATE, 1.9 * RATE)).toEqual(sine(3).subarray(1.25 * RATE, 1.9 * RATE))
    expect(peak(output, 2.05, 2.1)).toBeGreaterThan(0.3)
    expect(peak(output, 2.55, 3)).toBe(0)
    expect(steepest(output)).toBeLessThan(steepest(sine(1)) * 1.3)
  })
})
