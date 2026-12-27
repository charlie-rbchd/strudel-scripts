import { describe, expect, it } from 'vitest'
import { createJuno } from '../../src/effects/juno'
import { createLine } from '../../src/effects/line'
import { createTape } from '../../src/effects/tape'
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

describe('the tape', () => {
  const play = (input: Float32Array[], amounts: { wow?: number; flutter?: number }, until = Infinity) => {
    const tape = createTape(RATE, createLine)
    const set: Play = (from, to, on, frame) => tape(from, to, on ? { wow: 0, flutter: 0, ...amounts } : off, frame)
    const off = { wow: 0, flutter: 0 }
    return run(set, input, (time) => (time < until ? 1 : 0))
  }
  // the pitch of each period of a sine, in cents from what it was
  const cents = (x: Float32Array, hz: number) => {
    const zeros = [...x].flatMap((v, i) => (i && x[i - 1] <= 0 && v > 0 ? [i - v / (v - x[i - 1])] : []))
    return zeros.slice(1).map((at, i) => 1200 * Math.log2(RATE / (at - zeros[i]) / hz))
  }
  const range = (x: number[]) => [Math.min(...x), Math.max(...x)]
  const turns = (x: number[]) => x.filter((v, i) => i && v > 0 !== x[i - 1] > 0).length

  it('only delays the sound by 2 samples at 0', () => {
    const input = noise(0.2)
    const [output] = play([input], {})
    output.subarray(2).forEach((x, i) => expect(x).toBeCloseTo(input[i], 6))
  })

  it('bends the pitch both ways, slowly with wow and fast with flutter', () => {
    const [wow, flutter] = [{ wow: 1 }, { flutter: 1 }].map((amounts) => cents(play([sine(8, 1000)], amounts)[0], 1000))
    for (const [low, high] of [range(wow), range(flutter)]) {
      expect(low).toBeGreaterThan(-60)
      expect(low).toBeLessThan(-10)
      expect(high).toBeGreaterThan(10)
      expect(high).toBeLessThan(60)
    }
    expect(turns(wow) / 8).toBeLessThan(3)
    expect(turns(flutter) / 8).toBeGreaterThan(8)
    const [low, high] = range(cents(play([sine(8, 1000)], { wow: 0.2 })[0], 1000))
    expect(high - low).toBeLessThan((range(wow)[1] - range(wow)[0]) / 4)
  })

  it('is the same for all the notes of a chord, and for both sides', () => {
    const [a, b] = [sine(1, 440), sine(1, 660)]
    const amounts = { wow: 0.7, flutter: 0.4 }
    const [together, right] = play([a.map((x, i) => x + b[i]), a], amounts)
    const apart = [a, b].map((x) => play([x], amounts)[0])
    together.forEach((x, i) => expect(x).toBeCloseTo(apart[0][i] + apart[1][i], 4))
    expect(right).toEqual(apart[0])
  })

  it('bends less than a semitone or so while an amount changes, without a click', () => {
    const input = sine(3, 1000)
    const [output] = play([input], { wow: 1, flutter: 1 }, 1)
    const [low, high] = range(cents(output.subarray(0.9 * RATE), 1000))
    expect(low).toBeGreaterThan(-110)
    expect(high).toBeLessThan(110)
    expect(steepest(output)).toBeLessThan(steepest(input) * 1.1)
  })
})
