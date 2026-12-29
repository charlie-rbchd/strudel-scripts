import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import * as parts from '../../src/effects/grain-parts'
import { createHaze, HAZE_CONTROLS, hazeDefault, type HazeParams } from '../../src/effects/haze'
import { RATE } from './voice'

const BLOCK = 128
type Settings = Partial<HazeParams>
const DEFAULTS = {
  ...Object.fromEntries(HAZE_CONTROLS.map((name) => [name, hazeDefault(name)])),
  cycle: 1,
  open: 1,
} as HazeParams
const run = (input: Float32Array, settings: Settings | ((time: number) => Settings), side = 0) => {
  const play = createHaze(RATE, parts)
  const output = [0, 1].map(() => new Float32Array(input.length))
  for (let i = 0; i < input.length; i += BLOCK) {
    const now = typeof settings === 'function' ? settings(i / RATE) : settings
    const part = (x: Float32Array) => x.subarray(i, i + BLOCK)
    play([part(input)], output.map(part), { ...DEFAULTS, ...now })
  }
  return output[side]
}
const sound = (seconds: number, fn: (time: number) => number) =>
  Float32Array.from({ length: Math.floor((seconds * RATE) / BLOCK) * BLOCK }, (_, i) => fn(i / RATE))
const sine = (seconds: number, hz: number, until = Infinity) =>
  sound(seconds, (t) => (t < until ? 0.3 * Math.sin(2 * Math.PI * hz * t) : 0))
const click = (seconds: number) => sound(seconds, (t) => (t < 0.004 ? 0.5 * Math.sin(2 * Math.PI * 1000 * t) : 0))
const between = (x: Float32Array, from: number, to: number) => x.subarray(from * RATE, to * RATE)
const rms = (x: Float32Array) => Math.sqrt(x.reduce((sum, v) => sum + v * v, 0) / x.length)
const peak = (x: Float32Array) => x.reduce((max, v) => Math.max(max, Math.abs(v)), 0)
// how often it crosses the middle, in Hz: its pitch, or how bright it is
const crossings = (x: Float32Array) => {
  const count = x.reduce((n, v, i) => n + (i && v > 0 !== x[i - 1] > 0 ? 1 : 0), 0)
  return (count * RATE) / x.length / 2
}

describe('the haze', () => {
  // not a spy, which would remember each of the millions of calls
  const { random } = Math
  beforeEach(() => {
    let seed = 1
    Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  })
  afterEach(() => {
    Math.random = random
  })

  it('passes the sound as it is at 0', () => {
    const input = sine(1, 440)
    expect(run(input, { haze: 0 })).toEqual(input)
  })

  it('repeats on time without density, each softer than the last', () => {
    const output = run(click(2), { haze: 1, hazedensity: 0, hazetime: 1 / 8, cycle: 2 })
    const echoes = [1, 2, 3, 4].map((n) => peak(between(output, n / 4 - 0.01, n / 4 + 0.03)))
    echoes.forEach((level, i) => expect(level).toBeLessThan(i ? echoes[i - 1] : 1))
    expect(echoes[3]).toBeGreaterThan(0.01)
    for (const n of [0, 1, 2, 3]) expect(peak(between(output, n / 4 + 0.05, n / 4 + 0.23))).toBeLessThan(0.001)
  })

  it('makes the left faster with its width, and leaves the right on the beat', () => {
    const echoes = (hazewidth: number, side: number) => {
      const output = run(click(2), { haze: 1, hazedensity: 0, hazetime: 0.4, hazewidth }, side)
      return output.findIndex((v) => Math.abs(v) > 0.02) / RATE
    }
    for (const [width, left] of [
      [0, 0.4],
      [0.5, 0.3],
      [1, 0.2],
    ]) {
      expect(echoes(width, 0)).toBeCloseTo(left, 2)
      expect(echoes(width, 1)).toBeCloseTo(0.4, 2)
    }
  })

  it('has a small room that does not ring like metal', () => {
    const noise = sound(1.5, (t) => (t < 0.002 ? 0.7 * (2 * Math.random() - 1) : 0))
    const settings = { haze: 1, hazedensity: 1, hazetime: 0.05, hazedecay: 0.75, hazedegrade: 0, hazefilter: 0.5 }
    const tail = between(run(noise, settings), 0.1, 0.35)
    // how even its spectrum is: a noise is around -2.5 dB here, and a few tones are far lower
    const bands = Array.from({ length: 150 }, (_, i) => {
      const hz = 300 + 18 * i
      let [re, im] = [0, 0]
      tail.forEach((v, n) => {
        const w = 1 - Math.cos((2 * Math.PI * n) / tail.length)
        re += w * v * Math.cos((2 * Math.PI * hz * n) / RATE)
        im += w * v * Math.sin((2 * Math.PI * hz * n) / RATE)
      })
      return re * re + im * im
    })
    const mean = bands.reduce((sum, v) => sum + v, 0) / bands.length
    const flat = Math.exp(bands.reduce((sum, v) => sum + Math.log(v), 0) / bands.length)
    expect(10 * Math.log10(flat / mean)).toBeGreaterThan(-8)
  })

  it('leaves nothing old for the next time it is a room', () => {
    const output = run(sine(9, 220, 1), (t) => ({ haze: 1, hazedecay: 0.2, hazedensity: t < 1 || t > 6 ? 1 : 0 }))
    expect(peak(between(output, 6, 9))).toBeLessThan(0.0001)
  })

  it('goes from echoes to a room as it gets denser', () => {
    // how much of the time there is something to hear: about a third is above the average in a noise
    const filled = (hazedensity: number) => {
      const tail = between(run(click(2), { haze: 1, hazedensity }), 1, 1.75)
      const level = rms(tail)
      return tail.filter((v) => Math.abs(v) > level).length / tail.length
    }
    const [none, few, blur, room] = [0, 0.3, 0.45, 1].map(filled)
    expect(none).toBeLessThan(0.03)
    expect(few).toBeGreaterThan(1.5 * none)
    expect(blur).toBeGreaterThan(1.5 * few)
    expect(room).toBeGreaterThan(0.2)
  })

  it('gets darker or thinner each time around, and more so when it is worn', () => {
    const noise = sound(4, (t) => (t < 0.5 ? 0.3 * (2 * Math.random() - 1) : 0))
    const colour = (settings: Settings) =>
      crossings(between(run(noise, { haze: 1, hazedecay: 0.8, ...settings }), 2, 3.5))
    const [dark, middle, thin] = [0.15, 0.5, 0.85].map((hazefilter) => colour({ hazefilter, hazedegrade: 0 }))
    expect(dark).toBeLessThan(middle / 3)
    expect(thin).toBeGreaterThan(middle)
    expect(colour({ hazefilter: 0.5, hazedegrade: 1, hazetime: 0.4 })).toBeLessThan(middle / 1.5) // also with the tones of its clock
  })

  it('closes at the bottom of its filter, also for the bass and what would go on forever', () => {
    const bass = sine(8, 65)
    const settings = { haze: 1, hazedecay: 1, hazeq: 1 }
    const output = run(bass, (t) => ({ ...settings, hazefilter: t < 4 ? 0.4 : 0 }))
    expect(rms(between(output, 3, 4))).toBeGreaterThan(0.1)
    expect(rms(between(output, 7, 8))).toBeLessThan(0.01)
    // and what is above that stays open for it
    expect(rms(between(run(bass, { ...settings, hazefilter: 0.2 }), 7, 8))).toBeGreaterThan(0.1)
  })

  // how much there is of a frequency
  const level = (x: Float32Array, hz: number) => {
    let [re, im] = [0, 0]
    x.forEach((v, i) => {
      const w = 1 - Math.cos((2 * Math.PI * i) / x.length)
      re += w * v * Math.cos((2 * Math.PI * hz * i) / RATE)
      im += w * v * Math.sin((2 * Math.PI * hz * i) / RATE)
    })
    return (2 * Math.hypot(re, im)) / x.length
  }

  it('rings where the filter closes, and whistles at the top of hazeq until it is off', () => {
    const noise = sound(20, (t) => (t < 1 ? 0.2 * (2 * Math.random() - 1) : 0))
    const settings = { haze: 1, hazefilter: 0.15, hazedegrade: 0, hazetime: 0.375 }
    // the strongest it gets around where the filter is, about 800 Hz
    const around = (x: Float32Array) => Math.max(...Array.from({ length: 40 }, (_, i) => level(x, 550 + 15 * i)))
    const [none, some, whistle] = [0, 0.6, 1].map((hazeq) => run(noise, { ...settings, hazeq }))
    expect(around(between(some, 2, 3))).toBeGreaterThan(2 * around(between(none, 2, 3)))
    expect(rms(between(some, 18, 20))).toBeLessThan(0.001)
    expect(rms(between(whistle, 18, 20))).toBeGreaterThan(0.03)
    expect(peak(whistle)).toBeLessThan(1)
    const ended = run(noise, (t) => ({ ...settings, hazeq: 1, haze: t < 8 ? 1 : 0 }))
    expect(rms(between(ended, 18, 20))).toBeLessThan(0.002)
  })

  it('gets grittier with wear, more so for longer times, and is silent after a while', () => {
    const input = sine(4, 441)
    // what is there apart from the note
    const grit = (settings: Settings) => {
      const tail = between(run(input, { haze: 1, hazedensity: 0, ...settings }), 3, 4)
      return 1 - level(tail, 441) ** 2 / 2 / rms(tail) ** 2
    }
    const [clean, worn, long] = [
      { hazedegrade: 0 },
      { hazedegrade: 1, hazetime: 0.05 },
      { hazedegrade: 1, hazetime: 0.6 },
    ].map(grit)
    expect(clean).toBeLessThan(0.001)
    expect(worn).toBeGreaterThan(0.003)
    expect(long).toBeGreaterThan(2 * worn)
    const ended = run(sine(12, 220, 1), { haze: 1, hazedegrade: 1, hazedecay: 0.5 })
    expect(rms(between(ended, 10, 12))).toBeLessThan(0.0001)
  })

  it('keeps a held sound moving when it influences itself, around the time that is set', () => {
    const held = sound(14, (t) =>
      [1, 2, 3, 4, 5].reduce((sum, k) => sum + (0.15 / k) * Math.sin(2 * Math.PI * 65 * k * t), 0),
    )
    // how uneven the echoes are, once they have settled
    const uneven = (hazeself: number) => {
      const output = run(held, { haze: 1, hazedecay: 0.85, hazetime: 0.45, hazedensity: 0.1, hazeself })
      const levels = Array.from({ length: 70 }, (_, i) => rms(between(output, 7 + i / 10, 7.1 + i / 10)))
      return Math.max(...levels) / Math.min(...levels)
    }
    expect(uneven(0.4)).toBeGreaterThan(1.3 * uneven(0))
    // clicks that are all the same come back on time
    const clicks = sound(8, (t) => (t % 1 < 0.004 ? 0.5 * Math.sin(2 * Math.PI * 1000 * t) : 0))
    const echoes = run(clicks, { haze: 1, hazedensity: 0, hazedecay: 0, hazetime: 0.4, hazeself: 0.3 })
    const late = between(echoes, 7, 8).findIndex((v) => Math.abs(v) > 0.05) / RATE
    expect(Math.abs(late - 0.4)).toBeLessThan(0.01)
  })

  it('gets warmer before it gets noisy, also for soft sounds', () => {
    // the second harmonic, what is not a harmonic, and the offset, next to the note
    const parts = (hazedegrade: number) => {
      const settings = { haze: 1, hazedensity: 0, hazedecay: 0.7, hazetime: 0.4, hazefilter: 0.5, hazedegrade }
      const input = sound(4, (t) => 0.05 * Math.sin(2 * Math.PI * 200 * t))
      const tail = between(run(input, settings), 2.9, 3.9)
      const note = level(tail, 200)
      return { warm: level(tail, 400) / note, noise: level(tail, 730) / note, offset: level(tail, 0) / note }
    }
    const [clean, warm, worn] = [0, 0.4, 1].map(parts)
    expect(clean.warm).toBeLessThan(0.002)
    expect(warm.warm).toBeGreaterThan(0.08)
    expect(warm.noise).toBeLessThan(0.002)
    expect(worn.noise).toBeGreaterThan(2 * warm.noise)
    for (const { offset } of [clean, warm, worn]) expect(offset).toBeLessThan(0.05)
  })

  it('hisses more for longer times when it is worn, and not when it is clean', () => {
    // what is there besides a click and its only echo
    const hiss = (hazetime: number, hazedegrade: number) =>
      rms(between(run(click(1), { haze: 1, hazedensity: 0, hazetime, hazedegrade, hazedecay: 0 }), 0.25, 0.45))
    expect(hiss(0.9, 0.8)).toBeGreaterThan(3 * hiss(0.1, 0.8))
    expect(hiss(0.9, 0.2)).toBeLessThan(0.00001)
  })

  it('is about as loud as the sound, until near the top of the decay', () => {
    const input = sound(10, (t) => {
      const hz = 110 * 2 ** ([0, 3, 7, 10, 12, 5][Math.floor(t * 4) % 6] / 12)
      return 0.1 * (Math.sin(2 * Math.PI * hz * t) + Math.sin(4 * Math.PI * hz * t) + Math.sin(6 * Math.PI * hz * t))
    })
    for (const hazedensity of [0, 0.5, 1])
      for (const hazedecay of [0, 0.5, 0.9]) {
        const output = run(input, { haze: 1, hazedensity, hazedecay })
        const louder = 20 * Math.log10(rms(between(output, 4, 10)) / rms(between(input, 4, 10)))
        expect(Math.abs(louder)).toBeLessThan(7)
      }
  })

  it('keeps the bass, each time around', () => {
    // for how much of a second is left of it later
    const left = (hz: number) => {
      const output = run(sine(4, hz, 1), { haze: 1, hazedecay: 0.8, hazedegrade: 0, hazefilter: 0.5 })
      return rms(between(output, 3, 4)) / rms(between(output, 1, 2))
    }
    expect(left(50)).toBeGreaterThan(0.6 * left(300))
  })

  it('keeps short notes about as loud when it gets denser', () => {
    const notes = sound(6, (t) => 0.3 * Math.sin(2 * Math.PI * 196 * t) * Math.exp(-(t % 0.25) * 48))
    // the loudest tenth, in pieces of 50 ms
    const loudness = (x: Float32Array) => {
      const pieces = Array.from({ length: 60 }, (_, i) => rms(between(x, 3 + i / 20, 3 + (i + 1) / 20)))
      const loudest = pieces.sort((a, b) => b - a).slice(0, 6)
      return 20 * Math.log10(loudest.reduce((sum, v) => sum + v, 0) / 6)
    }
    const [few, blur, room] = [0, 0.6, 1].map((hazedensity) =>
      loudness(run(notes, { haze: 1, hazedensity, hazetime: 0.375 })),
    )
    for (const level of [blur, room]) expect(Math.abs(level - few)).toBeLessThan(5.5)
  })

  it('has a drone that is there at once, and stays', () => {
    const notes = sound(12, (t) => (t % 2 < 0.4 ? 0.2 * Math.sin(2 * Math.PI * 65.4 * t) : 0))
    const output = run(notes, { haze: 0.8, hazedensity: 0.8, hazedecay: 0.97, hazedegrade: 0.7, hazetime: 0.375 })
    // between the notes, which are at 0.14
    for (const from of [1, 5, 9, 11]) expect(rms(between(output, from, from + 1))).toBeGreaterThan(0.065)
  })

  it('goes on forever at the top of the decay, within bounds, until it is off or muted', () => {
    const input = sine(30, 220, 2)
    for (const hazedensity of [0, 1]) {
      const settings = { haze: 1, hazedecay: 1, hazedensity }
      const drone = run(input, settings)
      expect(peak(drone)).toBeLessThan(1)
      expect(rms(between(drone, 28, 30))).toBeGreaterThan(0.05)
      for (const end of [{ haze: 0 }, { open: 0 }]) {
        const ended = run(input, (t) => (t < 5 ? settings : { ...settings, ...end }))
        expect(rms(between(ended, 5.5, 6))).toBeGreaterThan(0.01) // it rings out
        expect(rms(between(ended, 28, 30))).toBeLessThan(0.002)
      }
    }
    const short = run(input, { haze: 1, hazedecay: 0.5 })
    expect(rms(between(short, 10, 11))).toBeLessThan(0.0001)
  })

  it('bends the pitch as the time moves, and then keeps to it', () => {
    const input = sine(4, 220)
    const output = run(input, (t) => ({ haze: 1, hazedensity: 0, hazedecay: 0, hazetime: t < 2 ? 0.1 : 0.3 }))
    expect(crossings(between(output, 1, 2))).toBeCloseTo(220, -1)
    expect(crossings(between(output, 2.05, 2.2))).toBeLessThan(180)
    expect(crossings(between(output, 3.6, 4))).toBeCloseTo(220, -1)
  })

  it('does not scratch or bend the pitch while the density moves', () => {
    const input = sine(4, 150)
    const output = run(input, (t) => ({
      haze: 1,
      hazedegrade: 0,
      hazedecay: 0.8,
      hazedensity: Math.min(1, Math.max(0, t - 2)),
    }))
    const tail = between(output, 2, 3)
    // what changes from one sample to the next, twice, is where a scratch would be
    const bends = tail.map((v, i) => (i > 1 ? v - 2 * tail[i - 1] + tail[i - 2] : 0))
    const plain = ((2 * Math.PI * 150) / RATE) ** 2
    expect(peak(bends)).toBeLessThan(3 * plain * peak(tail))
    expect(crossings(tail)).toBeCloseTo(150, -0.5)
  })

  it('stays within bounds, whatever moves it', () => {
    const input = sound(8, (t) => Math.sin(2 * Math.PI * 80 * t))
    const output = run(input, (t) => ({
      haze: 0.5 + 0.5 * Math.sin(3 * t),
      hazedensity: 0.5 + 0.5 * Math.sin(5 * t),
      hazetime: 4 + 4 * Math.sin(2 * t),
      hazedecay: 1,
      hazefilter: 0.5 + 0.5 * Math.sin(t),
      hazedegrade: 0.5 + 0.5 * Math.sin(7 * t),
      hazeself: 0.5 + 0.5 * Math.sin(4 * t),
    }))
    expect(output.every((v) => Math.abs(v) < 2.5)).toBe(true) // also not NaN
  })
})
