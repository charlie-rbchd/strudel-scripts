import { describe, expect, it } from 'vitest'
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
    for (const [[low, high], least, most] of [
      [range(wow), 30, 100],
      [range(flutter), 20, 70],
    ] as const) {
      expect(low).toBeGreaterThan(-most)
      expect(low).toBeLessThan(-least)
      expect(high).toBeGreaterThan(least)
      expect(high).toBeLessThan(most)
    }
    expect(turns(wow) / 8).toBeLessThan(5)
    expect(turns(flutter) / 8).toBeGreaterThan(8)
    const [low, high] = range(cents(play([sine(8, 1000)], { wow: 0.2 })[0], 1000))
    expect(high - low).toBeLessThan((range(wow)[1] - range(wow)[0]) / 4)
  })

  it('mostly runs nearly right, and further off at some times than at others', () => {
    const off = cents(play([sine(30, 1000)], { wow: 1 })[0], 1000).map(Math.abs)
    const typical = [...off].sort((a, b) => a - b)[off.length >> 1]
    expect(typical).toBeLessThan(Math.max(...off) / 5)
    const furthest = Array.from({ length: 10 }, (_, i) => Math.max(...off.slice(3000 * i, 3000 * (i + 1))))
    expect(Math.max(...furthest)).toBeGreaterThan(2 * Math.min(...furthest))
  })

  it('is the same for all the notes of a chord, and for both sides', () => {
    const [a, b] = [sine(1, 440), sine(1, 660)]
    const amounts = { wow: 0.7, flutter: 0.4 }
    const [together, right] = play([a.map((x, i) => x + b[i]), a], amounts)
    const apart = [a, b].map((x) => play([x], amounts)[0])
    together.forEach((x, i) => expect(x).toBeCloseTo(apart[0][i] + apart[1][i], 4))
    expect(right).toEqual(apart[0])
  })

  it('bends less than two semitones while an amount changes, without a click', () => {
    const input = sine(3, 1000)
    const [output] = play([input], { wow: 1, flutter: 1 }, 1)
    const [low, high] = range(cents(output.subarray(0.9 * RATE), 1000))
    expect(low).toBeGreaterThan(-200)
    expect(high).toBeLessThan(200)
    expect(steepest(output)).toBeLessThan(steepest(input) * 1.1)
  })
})
