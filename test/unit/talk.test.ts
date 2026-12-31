import { describe, expect, it } from 'vitest'
import { createTalk, TALK_CONTROLS, talkDefault, type TalkParams, VOWELS } from '../../src/effects/talk'
import { RATE } from './voice'

const BLOCK = 128
const DEFAULTS = Object.fromEntries(TALK_CONTROLS.map((name) => [name, talkDefault(name)])) as TalkParams
type Settings = Partial<TalkParams>
const run = (input: Float32Array, settings: Settings | ((time: number) => Settings)) => {
  const play = createTalk(RATE, VOWELS)
  const output = [0, 1].map(() => new Float32Array(input.length))
  for (let i = 0; i < input.length; i += BLOCK) {
    const now = typeof settings === 'function' ? settings(i / RATE) : settings
    const part = (x: Float32Array) => x.subarray(i, i + BLOCK)
    play([part(input)], output.map(part), { ...DEFAULTS, talk: 1, ...now })
  }
  return output
}
const LENGTH = Math.floor(RATE / 2 / BLOCK) * BLOCK
const sine = (hz: number, level = 0.1) =>
  Float32Array.from({ length: LENGTH }, (_, i) => level * Math.sin((2 * Math.PI * hz * i) / RATE))
const peak = (x: Float32Array) => x.reduce((max, v) => Math.max(max, Math.abs(v)), 0)
// how much of a frequency gets through, once it is steady
const through = (hz: number, settings: Settings, side = 0) =>
  peak(run(sine(hz), settings)[side].subarray(LENGTH / 2)) / 0.1

describe('talk', () => {
  it('passes the sound as it is at 0', () => {
    const input = sine(300)
    expect(run(input, { talk: 0 })).toEqual([input, input])
  })

  it('has peaks an octave apart when it is a filter', () => {
    const settings = { talkblend: 0, talkq: 0.7 }
    const [at, between] = [
      [500, 1000, 2000, 4000],
      [707, 1414, 2828],
    ].map((all) => all.map((hz) => through(hz, settings)))
    expect(Math.min(...at)).toBeGreaterThan(3 * Math.max(...between))
    expect(Math.max(...at) / Math.min(...at)).toBeLessThan(1.3) // as loud as each other
  })

  it.each(['a', 'e', 'i', 'o', 'u'].map((name, i) => [name, i] as const))('says %s', (_, i) => {
    const [first, second] = VOWELS[i][0]
    const settings = { talkvowel: i / 4, talkq: 0.7 }
    const between = through(Math.sqrt(first * second), settings)
    expect(through(first, settings)).toBeGreaterThan(2 * between)
    expect(through(second, settings)).toBeGreaterThan(1.2 * between)
    // in a throat of half the size, all of it is an octave higher
    expect(through(2 * first, { ...settings, talkfreq: 1000 }) / through(first, settings)).toBeCloseTo(1, 1)
  })

  it('puts all peaks in one place without spread, and pulls left and right apart with a lot', () => {
    const settings = { talkblend: 0, talkq: 0.7 }
    expect(through(1000, { ...settings, talkspread: 0 })).toBeLessThan(0.2)
    const sides = (talkspread: number) => [0, 1].map((side) => through(500, { ...settings, talkspread }, side))
    expect(sides(0.5)[0]).toBe(sides(0.5)[1])
    const low = [0, 1].map((side) => through(500 * 2 ** -0.175, { ...settings, talkspread: 1 }, side))
    expect(low[0]).toBeGreaterThan(1.5 * low[1])
  })

  it('stays in bounds, and does not click as its settings jump', () => {
    const loud = run(sine(660, 1), { talkq: 1 })[0]
    expect(peak(loud)).toBeLessThanOrEqual(1)
    const steps = (x: Float32Array) => x.reduce((max, v, i) => Math.max(max, Math.abs(v - (x[i - 1] ?? 0))), 0)
    const still = steps(run(sine(300), { talkvowel: 0 })[0])
    const moved = steps(run(sine(300), (time) => ({ talkvowel: time < 0.2 ? 0 : 0.5, talk: time < 0.3 ? 1 : 0 }))[0])
    expect(moved).toBeLessThan(6 * still)
  })
})
