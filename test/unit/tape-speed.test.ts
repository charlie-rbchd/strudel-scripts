import { describe, expect, it } from 'vitest'
import { createTapeSpeed, type TapeSpeedSettings } from '../../src/effects/tape-speed'
import { RATE } from './voice'

const BLOCK = 128
// a cycle is a second
const run = (input: Float32Array, settings: (time: number) => Partial<TapeSpeedSettings>) => {
  const play = createTapeSpeed(RATE)
  const output = [0, 1].map(() => new Float32Array(input.length))
  for (let i = 0; i + BLOCK <= input.length; i += BLOCK)
    play(
      [input.subarray(i, i + BLOCK)],
      output.map((x) => x.subarray(i, i + BLOCK)),
      { tapespeed: 1, tapelength: 1, cycle: 1, origin: 0, open: 1, ...settings(i / RATE) },
      i,
    )
  return output[0]
}
const sound = (seconds: number, fn: (time: number) => number) =>
  Float32Array.from({ length: Math.floor((seconds * RATE) / BLOCK) * BLOCK }, (_, i) => fn(i / RATE))
const sine = (seconds: number, hz: number) => sound(seconds, (t) => 0.3 * Math.sin(2 * Math.PI * hz * t))
// short tones that start at these times in each cycle
const hits = (seconds: number, ...times: number[]) =>
  sound(seconds, (t) => (times.some((at) => t % 1 >= at && t % 1 < at + 0.02) ? 0.5 * Math.sin(2000 * Math.PI * t) : 0))
const between = (x: Float32Array, from: number, to: number) => x.subarray(from * RATE, to * RATE)
const crossings = (x: Float32Array) => x.reduce((n, v, i) => n + (i && x[i - 1] <= 0 && v > 0 ? 1 : 0), 0)
const peak = (x: Float32Array) => x.reduce((max, v) => Math.max(max, Math.abs(v)), 0)
const steepest = (x: Float32Array) => x.reduce((max, v, i) => (i ? Math.max(max, Math.abs(v - x[i - 1])) : 0), 0)
// when the tones start and end
const parts = (x: Float32Array, from: number, to: number) => {
  const found: number[][] = []
  for (let i = from * RATE; i < to * RATE; i++) {
    if (Math.abs(x[i]) < 0.1) continue
    const last = found.at(-1)
    if (last && i / RATE - last[1] < 0.01) last[1] = i / RATE
    else found.push([i / RATE, i / RATE])
  }
  return found
}
const close = (time: number) => expect.closeTo(time, 1.7) // within 10 ms

describe('the tape speed', () => {
  it('passes the sound as it is at 1, and again after another speed', () => {
    const input = sine(3, 440)
    expect(run(input, () => ({}))).toEqual(input)
    const output = run(input, (t) => ({ tapespeed: t > 0.5 && t < 1.5 ? -1 : 1 }))
    expect(between(output, 1.6, 3)).toEqual(between(input, 1.6, 3))
    const muted = run(input, (t) => ({ tapespeed: 0.5, open: t > 1.5 ? 0 : 1 }))
    expect(between(muted, 1.6, 3)).toEqual(between(input, 1.6, 3))
  })

  it('changes the pitch with the speed', () => {
    for (const tapespeed of [0.5, 2, 3, -1, -0.5, -2]) {
      const output = run(sine(5, 400), () => ({ tapespeed }))
      expect(crossings(between(output, 4.2, 4.8)) / 0.6 / 400).toBeCloseTo(Math.abs(tapespeed), 1)
    }
  })

  it('plays the current piece slower, from its start', () => {
    const output = run(hits(4, 0, 0.25, 0.75), (t) => ({ tapespeed: t < 2 ? 1 : 0.5 }))
    expect(parts(output, 2, 4)).toEqual([
      [close(2), close(2.04)],
      [close(2.5), close(2.54)],
      [close(3), close(3.04)],
      [close(3.5), close(3.54)],
    ])
  })

  it('plays the piece before backwards, on the beat', () => {
    const output = run(hits(5, 0.25), (t) => ({ tapespeed: t < 2 ? 1 : -1 }))
    const ends = parts(output, 2, 5).map(([, end]) => end)
    expect(ends).toEqual([close(2.75), close(3.75), close(4.75)]) // where they started, which is now the end
  })

  it('plays faster and catches up at the end of the piece', () => {
    const output = run(hits(5, 0, 0.5), (t) => ({ tapespeed: t < 2 ? 1 : 2 }))
    const starts = parts(output, 3, 5).map(([start]) => start)
    expect(starts).toEqual([3, 3.25, 3.5, 3.75, 4, 4.25, 4.5, 4.75].map(close))
  })

  it('takes shorter pieces', () => {
    const output = run(hits(4, 0, 0.5), () => ({ tapespeed: 0.5, tapelength: 0.5 }))
    expect(parts(output, 2, 4).map(([start]) => start)).toEqual([2, 2.5, 3, 3.5].map(close))
  })

  it('is silent when it stands still', () => {
    expect(
      peak(
        between(
          run(sine(2, 440), (t) => ({ tapespeed: t < 1 ? 1 : 0 })),
          1.5,
          1.95,
        ),
      ),
    ).toBeLessThan(0.001)
  })

  it('does not click, however it is turned', () => {
    const input = sine(12, 200)
    const output = run(input, (t) => ({ tapespeed: 4 * Math.sin(t * 2), tapelength: 0.3 }))
    expect(output.every(Number.isFinite)).toBe(true)
    expect(steepest(output)).toBeLessThan(steepest(input) * 5) // it is up to 4 times as fast
    const steps = run(input, (t) => ({ tapespeed: [1, -1, 2, 0.5, 1, -2, 0][Math.floor(t * 1.7) % 7] }))
    expect(steepest(steps)).toBeLessThan(steepest(input) * 3)
  })

  it('stays within what it has recorded, with pieces that are too long', () => {
    const output = run(sine(30, 200), () => ({ tapespeed: -4, tapelength: 64 }))
    expect(steepest(output)).toBeLessThan(0.05)
    expect(peak(between(output, 20, 30))).toBeGreaterThan(0.2)
  })
})
