import { describe, expect, it } from 'vitest'
import { createDco } from '../../src/synths/oscillator'
import { RATE } from './voice'

const BLOCK = 128
const HZ = RATE / 367 // about c3
type Settings = Partial<Record<'frequency' | 'detune' | 'pulsewidth' | 'warp' | 'ramp' | 'pulse' | 'sub', number>>
// one second of it
const play = (settings: Settings | ((time: number) => Settings), start = 0) => {
  const run = createDco(RATE, start)
  const output = new Float32Array(BLOCK * 375)
  for (let i = 0; i < output.length; i += BLOCK) {
    const now = typeof settings === 'function' ? settings(i / RATE) : settings
    const all = { frequency: HZ, detune: 0, glide: 0, pulsewidth: 0, warp: 0, ramp: 0, pulse: 0, sub: 0, ...now }
    const params = Object.fromEntries(Object.entries(all).map(([name, value]) => [name, [value]]))
    run([], [output.subarray(i, i + BLOCK)], params as unknown as Parameters<typeof run>[2], i)
  }
  return output
}
// how strong a frequency is in it, over a second
const at = (x: Float32Array, hz: number) => {
  let [re, im, all] = [0, 0, 0]
  x.forEach((v, i) => {
    const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / x.length)
    re += w * v * Math.cos((2 * Math.PI * hz * i) / RATE)
    im += w * v * Math.sin((2 * Math.PI * hz * i) / RATE)
    all += w
  })
  return (2 * Math.hypot(re, im)) / all
}
const LEVEL = 0.255
const mean = (x: Float32Array) => x.reduce((sum, v) => sum + v, 0) / x.length

describe('the dco', () => {
  it('has the harmonics of a ramp, a pulse and a sub', () => {
    const [ramp, square, narrow, sub] = [{ ramp: 1 }, { pulse: 1 }, { pulse: 1, pulsewidth: 0.5 }, { sub: 1 }].map(
      (x) => play(x),
    )
    for (const n of [1, 2, 3, 10, 30, 80]) {
      const close = (is: number, wanted: number) => expect(Math.abs(is - wanted)).toBeLessThan(0.1 * wanted + 0.0003)
      close(at(ramp, n * HZ), (LEVEL * 2) / Math.PI / n)
      close(at(square, n * HZ), n % 2 ? (LEVEL * 4) / Math.PI / n : 0)
      close(at(narrow, n * HZ), (LEVEL * 4 * Math.abs(Math.sin((Math.PI * n) / 4))) / Math.PI / n)
      close(at(sub, (n * HZ) / 2), n % 2 ? (LEVEL * 4) / Math.PI / n : 0)
    }
    for (const x of [ramp, square, narrow, sub]) expect(Math.abs(mean(x))).toBeLessThan(0.002)
  })

  it('adds nearly nothing that is not in the wave', () => {
    // high, where the tones above what can be played would fold back
    for (const wave of [{ ramp: 1 }, { pulse: 1, pulsewidth: 0.3 }, { ramp: 1, warp: 0.6 }]) {
      const hz = 1567.98
      const x = play({ ...wave, frequency: hz })
      let worst = 0
      for (let f = 100; f < 12000; f += 50) {
        const off = Math.abs(f / hz - Math.round(f / hz)) * hz
        if (off > 60) worst = Math.max(worst, at(x, f))
      }
      expect(20 * Math.log10(worst / at(x, hz))).toBeLessThan(-50)
    }
  })

  it('keeps the note with hard sync, and brings out the pitch of the ramp', () => {
    const x = play({ ramp: 1, warp: Math.sqrt(1.5 / 4) }) // an octave and a half, 2.83 times as fast
    const plain = play({ ramp: 1 })
    x.subarray(1000, 5000).forEach((v, i) => expect(v).toBeCloseTo(x[1000 + i + 367], 2))
    expect(at(x, 3 * HZ)).toBeGreaterThan(at(x, HZ))
    expect(at(x, 3 * HZ)).toBeGreaterThan(2 * at(plain, 3 * HZ))
  })

  it('flips the sub once in each cycle of the ramp, also with hard sync', () => {
    // how many times faster the ramp is, and how often the sub flips in a cycle of the note
    for (const [faster, flips] of [
      [1, 1],
      [1.4, 1],
      [1.6, 2],
      [2.4, 2],
      [2.6, 3],
      [4, 4],
    ]) {
      const x = play({ sub: 1, warp: Math.sqrt(Math.log2(faster) / 4) }).subarray(1000, 1000 + 367 * 20)
      const count = x.reduce((n, v, i) => n + (i && v > 0 !== x[i - 1] > 0 ? 1 : 0), 0)
      expect(Math.abs(count - 20 * flips)).toBeLessThanOrEqual(1)
    }
    // an octave below the note for an odd number, and the note itself for an even one
    const [odd, even] = [2.8, 2.2].map((faster) => play({ sub: 1, warp: Math.sqrt(Math.log2(faster) / 4) }))
    expect(at(odd, HZ / 2)).toBeCloseTo(0.043, 3) // with flips at 0.18, 0.54 and 0.89 of a cycle
    expect(at(even, HZ / 2)).toBeLessThan(0.001)
    expect(at(even, HZ)).toBeGreaterThan(0.05)
  })

  it('locks the waves together, so that they add up the same way every time', () => {
    const [ramp, pulse, sub, all] = [{ ramp: 1 }, { pulse: 1 }, { sub: 1 }, { ramp: 1, pulse: 1, sub: 1 }].map((x) =>
      play(x),
    )
    all.forEach((v, i) => expect(v).toBeCloseTo(ramp[i] + pulse[i] + sub[i], 5))
  })

  it('has a ramp and a pulse that make each other stronger', () => {
    for (const pulsewidth of [0, 0.3, 0.6]) {
      const [ramp, pulse, both] = [{ ramp: 0.8 }, { pulse: 0.4 }, { ramp: 0.8, pulse: 0.4 }].map((x) =>
        at(play({ pulsewidth, ...x }), HZ),
      )
      expect(both).toBeGreaterThan(0.85 * (ramp + pulse))
    }
  })

  it('starts on time', () => {
    const [x, late] = [play({ ramp: 1 }), play({ ramp: 1 }, 1000)]
    expect(late.subarray(0, 1000).every((v) => v === 0)).toBe(true)
    expect(late.subarray(1000)).toEqual(x.subarray(0, x.length - 1000))
  })

  it('stays within bounds, whatever moves it', () => {
    const x = play((t) => ({
      frequency: 3000 * Math.sin(50 * t),
      detune: 9000 * Math.sin(3 * t),
      pulsewidth: 3 * Math.sin(20 * t),
      warp: 2 * Math.sin(7 * t),
      ramp: 1,
      pulse: 1,
      sub: 1,
    }))
    x.forEach((v) => expect(Math.abs(v)).toBeLessThan(2)) // also not NaN
  })
})
