import { describe, expect, it } from 'vitest'
import { createComplex } from '../../src/synths/complex'
import { RATE } from './voice'

const BLOCK = 128
const HZ = RATE / 367 // about c3
const DEFAULTS = {
  frequency: HZ,
  detune: 0,
  glide: 0,
  warp: 0,
  bias: 0,
  width: 0,
  cross: 0,
  ratio: 1,
  back: 0,
  self: 0,
  across: 0,
  sub: 0,
}
type Settings = Partial<typeof DEFAULTS>
// one second of it, left and right
const play = (settings: Settings | ((time: number) => Settings), start = 0) => {
  const run = createComplex(RATE, start)
  const output = [0, 1].map(() => new Float32Array(BLOCK * 375))
  for (let i = 0; i < output[0].length; i += BLOCK) {
    const now = typeof settings === 'function' ? settings(i / RATE) : settings
    const params = Object.fromEntries(Object.entries({ ...DEFAULTS, ...now }).map(([name, value]) => [name, [value]]))
    const block = output.map((side) => side.subarray(i, i + BLOCK))
    run([], block, params as unknown as Parameters<typeof run>[2], i)
  }
  return output
}
// how strong a frequency is in the last half second
const at = (all: Float32Array, hz: number) => {
  const x = all.subarray(all.length / 2)
  let [re, im] = [0, 0]
  x.forEach((v, i) => {
    const w = 1 - Math.cos((2 * Math.PI * i) / x.length)
    re += w * v * Math.cos((2 * Math.PI * hz * i) / RATE)
    im += w * v * Math.sin((2 * Math.PI * hz * i) / RATE)
  })
  return (2 * Math.hypot(re, im)) / x.length
}
const rms = (x: Float32Array) => Math.sqrt(x.reduce((sum, v) => sum + v * v, 0) / x.length)
const harmonics = (x: Float32Array, hz = HZ) => Array.from({ length: 20 }, (_, i) => at(x, (i + 1) * hz))
// where the middle of the spectrum is, in harmonics
const brightness = (x: Float32Array) => {
  const all = harmonics(x)
  return all.reduce((sum, v, i) => sum + v * (i + 1), 0) / all.reduce((sum, v) => sum + v, 0)
}

describe('the complex oscillator', () => {
  it('is a sine, until something is turned up', () => {
    const [note, ...rest] = harmonics(play({})[0])
    expect(note).toBeCloseTo(0.24, 2)
    rest.forEach((level) => expect(level).toBeLessThan(0.0001))
  })

  it('gets brighter as it is folded, and keeps the note and its loudness', () => {
    const plain = play({})[0]
    let last = brightness(plain)
    for (const warp of [0.25, 0.5, 0.75, 1]) {
      const x = play({ warp })[0]
      expect(brightness(x)).toBeGreaterThan(last + 0.1)
      last = brightness(x)
      expect(at(x, HZ) / at(plain, HZ)).toBeGreaterThan(0.5)
      expect(rms(x) / rms(plain)).toBeCloseTo(1, 1)
    }
  })

  it('has odd harmonics when the folds are the same up and down, and even ones when they are not', () => {
    const part = (x: Float32Array, odd: number) => {
      const all = harmonics(x).slice(1) // from the second on
      return all.filter((_, i) => i % 2 === odd).reduce((sum, v) => sum + v, 0)
    }
    const [same, between, uneven] = [0, 0.5, 1].map((bias) => play({ warp: 0.5, bias })[0])
    expect(part(same, 0)).toBeLessThan(0.02 * part(same, 1))
    expect(part(uneven, 1)).toBeLessThan(0.02 * part(uneven, 0))
    expect(part(between, 0) / part(between, 1)).toBeGreaterThan(0.2)
    for (const x of [same, between, uneven]) expect(Math.abs(at(x, 0))).toBeLessThan(0.002)
  })

  it('folds the left and the right differently, with the note in the middle', () => {
    const [left, right] = play({ warp: 0.5, width: 1 })
    expect(at(left, HZ) / at(right, HZ)).toBeCloseTo(1, 1)
    expect(rms(left) / rms(right)).toBeCloseTo(1, 1)
    expect(brightness(right)).toBeGreaterThan(brightness(left) + 0.5)
    const [a, b] = play({ warp: 0.5 })
    expect(a).toEqual(b)
  })

  it('has partials around the note, at the pitch of the second oscillator', () => {
    const x = play({ cross: 0.4, ratio: 1.4 })[0]
    for (const n of [2.4, 0.4]) expect(at(x, n * HZ)).toBeGreaterThan(0.1 * at(x, HZ))
    expect(at(x, 1.4 * HZ)).toBeLessThan(0.001)
    // and more of them when it goes both ways, still in tune
    const both = play({ cross: 0.4, back: 0.6 })[0]
    expect(brightness(both)).toBeGreaterThan(brightness(play({ cross: 0.4 })[0]) + 0.3)
    both.subarray(24000, 28000).forEach((v, i) => expect(v).toBeCloseTo(both[24000 + i + 367], 2))
  })

  it('moves the folds with the second oscillator, and stays as loud', () => {
    const still = play({ warp: 0.4 })[0]
    let last = brightness(still)
    for (const across of [0.5, 1]) {
      const x = play({ warp: 0.4, across })[0]
      expect(brightness(x)).toBeGreaterThan(last + 0.3)
      last = brightness(x)
      expect(Math.abs(20 * Math.log10(rms(x) / rms(still)))).toBeLessThan(2)
    }
    // also of a plain sine, and with partials of its own pitch
    const x = play({ across: 0.5, ratio: 1.4 })[0]
    expect(at(x, 2.4 * HZ)).toBeGreaterThan(0.01)
    expect(at(x, 0.4 * HZ)).toBeGreaterThan(0.01)
  })

  it('has a sub that nothing else changes', () => {
    const wild = { warp: 0.6, width: 1, cross: 0.5, back: 0.3, self: 0.3, across: 0.4 }
    for (const settings of [{}, wild])
      for (const [i, side] of play({ ...settings, sub: 1 }).entries()) {
        expect(at(side, HZ / 2)).toBeCloseTo(0.24, 2)
        const without = play(settings)[i]
        expect(Math.abs(at(side, HZ) - at(without, HZ))).toBeLessThan(0.001)
      }
  })

  it('goes from a sine to a ramp to noise as it moves itself', () => {
    const ramp = harmonics(play({ self: 0.6 })[0])
    ramp.slice(1).forEach((level, i) => expect(level).toBeLessThan(ramp[i])) // each softer than the last
    expect(ramp[9]).toBeGreaterThan(0.04 * ramp[0])
    const outside = (self: number) => at(play({ self })[0], 7.5 * HZ)
    expect(outside(0.6)).toBeLessThan(0.0001)
    expect(outside(1)).toBeGreaterThan(0.0005)
  })

  it('adds nearly nothing that is not in the sound, also in high notes', () => {
    const hz = 1571.3
    for (const settings of [
      { warp: 1 },
      { warp: 1, width: 1 },
      { warp: 0.5, cross: 0.5, ratio: 2 },
      { warp: 0.4, across: 0.5 },
    ]) {
      const x = play({ ...settings, frequency: hz })[0]
      let worst = 0
      for (let f = 100; f < 14000; f += 25) {
        const off = Math.abs(f / hz - Math.round(f / hz)) * hz
        if (off > 20) worst = Math.max(worst, at(x, f))
      }
      expect(20 * Math.log10(worst / at(x, hz))).toBeLessThan(-55)
    }
  })

  it('starts on time', () => {
    const [x, late] = [play({ warp: 0.5 })[0], play({ warp: 0.5 }, 1000)[0]]
    expect(late.subarray(0, 1000).every((v) => v === 0)).toBe(true)
    expect(late.subarray(1000)).toEqual(x.subarray(0, x.length - 1000))
  })

  it('goes on when a phase is a tiny bit below 0', () => {
    for (const ratio of [0.5, 1.4, 2, 3])
      for (const settings of [{ across: 0.5 }, { across: 0.5, cross: 0.3 }, { warp: 0.01, back: 0.5, cross: 0.5 }])
        for (const side of play({ ...settings, ratio })) expect(side.every(Number.isFinite)).toBe(true)
  })

  it('stays within bounds, whatever moves it', () => {
    const all = play((t) => ({
      frequency: 3000 * Math.sin(50 * t),
      detune: 9000 * Math.sin(3 * t),
      warp: 2 * Math.sin(7 * t),
      bias: 2 * Math.sin(5 * t),
      width: 2 * Math.sin(4 * t),
      cross: 2 * Math.sin(9 * t),
      ratio: 8 * Math.sin(2 * t),
      back: 2 * Math.sin(11 * t),
      self: 2 * Math.sin(6 * t),
      across: 2 * Math.sin(8 * t),
    }))
    all.forEach((side) => side.forEach((v) => expect(Math.abs(v)).toBeLessThan(1))) // also not NaN
  })
})
