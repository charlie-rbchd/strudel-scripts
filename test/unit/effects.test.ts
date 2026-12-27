import { describe, expect, it } from 'vitest'
import { createJuno } from '../../src/effects/juno'
import { createLine } from '../../src/effects/line'
import { RATE } from './voice'

const BLOCK = 128
type Play = (input: Float32Array[], output: Float32Array[], setting: number, frame: number) => void
// `setting` at a time in seconds
const run = (play: Play, input: Float32Array[], setting: (time: number) => number) => {
  const output = input.map((x) => new Float32Array(x.length))
  const part = (i: number) => (x: Float32Array) => x.subarray(i, i + BLOCK)
  for (let i = 0; i + BLOCK <= input[0].length; i += BLOCK)
    play(input.map(part(i)), output.map(part(i)), setting(i / RATE), i)
  return output
}
const sound = (seconds: number, fn: (time: number, i: number) => number) =>
  Float32Array.from({ length: Math.floor((seconds * RATE) / BLOCK) * BLOCK }, (_, i) => fn(i / RATE, i))
const sine = (seconds: number, hz: number) => sound(seconds, (t) => 0.5 * Math.sin(2 * Math.PI * hz * t))
const rms = (x: Float32Array) => Math.sqrt(x.reduce((sum, v) => sum + v * v, 0) / x.length)
const steepest = (x: Float32Array) => x.reduce((max, v, i) => (i ? Math.max(max, Math.abs(v - x[i - 1])) : 0), 0)
let seed = 1
const noise = (seconds: number) => sound(seconds, () => (seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5)

describe('the delay line', () => {
  it('reads between two samples', () => {
    const line = createLine(64)
    const at = (i: number) => Math.sin(i / 5)
    for (let i = 0; i < 200; i++) line.write(at(i))
    for (const delay of [1, 1.5, 20.25, 61]) expect(line.read(delay)).toBeCloseTo(at(199 - delay), 3)
  })
})

describe('the chorus', () => {
  const juno = () => createJuno(RATE, createLine)

  it('passes everything at 0', () => {
    const input = [sine(0.5, 440), sine(0.5, 300)]
    expect(run(juno(), input, () => 0)).toEqual(input)
  })

  // clicks, every 20 ms, and how long after each one the delayed one comes, in ms
  const every = 0.02 * RATE
  const delays = (mode: number) => {
    const clicks = sound(4, (_, i) => (i % every === 0 ? 1 : 0))
    return run(juno(), [clicks, clicks], () => mode).map((x) =>
      Array.from({ length: Math.floor(x.length / every) }, (_, n) => {
        const after = x.subarray(n * every + 10, (n + 1) * every)
        return ((after.indexOf(Math.max(...after)) + 10) / RATE) * 1000
      }),
    )
  }
  it.each([
    [1, 0.514, 2.13],
    [2, 0.842, 1.71],
  ])('moves left and right in opposite directions in mode %i', (mode, hz, depth) => {
    const [left, right] = delays(mode)
    const filters = 0.04 // they delay it a little too
    for (const side of [left, right]) {
      expect(Math.min(...side)).toBeCloseTo(3.3 + filters - depth, 1)
      expect(Math.max(...side)).toBeCloseTo(3.3 + filters + depth, 1)
    }
    left.forEach((ms, i) => expect((ms + right[i]) / 2).toBeCloseTo(3.3 + filters, 1))
    const lows = left.flatMap((ms, i) => (ms < left[i - 1] && ms <= left[i + 1] ? [i * 0.02] : []))
    const turns = lows.filter((time, i) => !i || time - lows[i - 1] > 0.5)
    expect(turns[1] - turns[0]).toBeCloseTo(1 / hz, 1)
  })

  it('is about as loud as the sound itself', () => {
    let last = 0
    const input = noise(2).map((x) => (last += 0.2 * (x - last))) // music has little above 10 kHz
    for (const mode of [1, 2])
      for (const side of run(juno(), [input, input], () => mode)) {
        expect(rms(side) / rms(input)).toBeGreaterThan(0.85)
        expect(rms(side) / rms(input)).toBeLessThan(1.1)
      }
  })

  it('does not click when the mode changes', () => {
    const input = sine(2, 300)
    const [left] = run(juno(), [input, input], (t) => (t < 0.5 ? 0 : t < 1 ? 1 : t < 1.5 ? 2 : 0))
    expect(steepest(left)).toBeLessThan(steepest(input) * 1.6)
    expect(left.subarray(1.6 * RATE)).toEqual(input.subarray(1.6 * RATE))
  })
})
