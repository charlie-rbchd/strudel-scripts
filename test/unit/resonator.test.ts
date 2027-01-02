import { describe, expect, it } from 'vitest'
import {
  createBody,
  createFilter,
  createLeveler,
  createModes,
  createResonator,
  createString,
  tightenString,
  type Model,
  type ResonatorParams,
  tuneStrings,
} from '../../src/synths/resonator'

const PARTS = { createBody, createLeveler, createFilter, createModes, createString, tuneStrings, tightenString }
const BLOCK = 128
const HZ = 220
interface Settings {
  hz?: number
  cents?: number | ((t: number) => number) // by the time in seconds
  structure?: number
  brightness?: number
  damping?: number
  position?: number
}
const play = (model: Model, { hz = HZ, cents = 0, ...rest }: Settings = {}, seconds = 1, rate = 48000, start = 0) => {
  const run = createResonator(rate, start, model, PARTS)
  const detune = (i: number) =>
    typeof cents === 'number' ? [cents] : Array.from({ length: BLOCK }, (_, j) => cents((i + j) / rate))
  const output = new Float32Array(Math.ceil((seconds * rate) / BLOCK) * BLOCK)
  let over = Infinity // seconds
  for (let i = 0; i < output.length && over === Infinity; i += BLOCK) {
    const params = { structure: 0.25, brightness: 0.5, damping: 0.8, position: 0.3, level: 1, glide: [0], ...rest }
    run.call(
      { port: { postMessage: () => void (over = i / rate) } },
      [],
      [output.subarray(i, i + BLOCK)],
      { ...params, frequency: [hz], detune: detune(i) } satisfies ResonatorParams,
      i,
    )
  }
  return { output, over }
}
// how strong a frequency is in it, over a second
const at = (x: Float32Array, hz: number, rate = 48000) => {
  let [re, im] = [0, 0]
  for (let i = 0; i < rate; i++) {
    const w = 1 - Math.cos((2 * Math.PI * i) / rate)
    re += w * x[i] * Math.cos((2 * Math.PI * hz * i) / rate)
    im += w * x[i] * Math.sin((2 * Math.PI * hz * i) / rate)
  }
  return (2 * Math.hypot(re, im)) / rate
}
const peak = (x: Float32Array) => x.reduce((max, v) => Math.max(max, Math.abs(v)), 0)
const MODELS: Model[] = ['modal', 'string', 'sympathetic']

describe('the resonators', () => {
  it('are in tune, however stiff the string and whatever the sample rate', () => {
    const cases: [Model, number, number, number][] = [
      ['modal', 0.75, 220, 48000],
      ...[0, 0.25, 0.5, 0.75, 1].flatMap((x): [Model, number, number, number][] => [
        ['string', x, 55, 48000],
        ['string', x, 880, 44100],
      ]),
    ]
    for (const [model, structure, hz, rate] of cases) {
      const { output } = play(model, { hz, structure }, 1.01, rate)
      const tuned = [-40, -20, -3, 0, 3, 20, 40].map((c) => at(output, hz * 2 ** (c / 1200), rate))
      expect(tuned.indexOf(Math.max(...tuned)), `${model} ${structure} ${hz}`).toBeCloseTo(3, -0.5)
    }
  })

  it('make the partials of a tight string uneven, but around where they belong', () => {
    const off = (structure: number, partial: number) => {
      const { output } = play('string', { structure, brightness: 0.8 }, 1.01)
      const cents = Array.from({ length: 61 }, (_, i) => 5 * i - 150)
      const levels = cents.map((c) => at(output, HZ * partial * 2 ** (c / 1200)))
      return cents[levels.indexOf(Math.max(...levels))]
    }
    for (const partial of [2, 3, 5]) expect(Math.abs(off(0.5, partial))).toBeLessThan(6)
    const [second, third, fifth] = [2, 3, 5].map((partial) => off(1, partial))
    for (const cents of [second, third]) expect(Math.abs(cents)).toBeLessThan(60)
    expect(third).toBeLessThan(-20)
    expect(fifth).toBeGreaterThan(80)
  })

  it('keep a tight string from clicking when its pitch moves', () => {
    const run = createResonator(48000, 0, 'string', PARTS)
    const output = new Float32Array(BLOCK * 750)
    for (let i = 0; i < output.length; i += BLOCK) {
      const settings = { structure: 1, brightness: 0.3, damping: 0.9, position: 0.3, level: 1 }
      const hz = 110 * 2 ** (2 * Math.min(1, Math.max(0, i / 48000 - 0.6)))
      run(
        undefined as never,
        [output.subarray(i, i + BLOCK)],
        { ...settings, frequency: [hz], detune: [0], glide: [0] },
        i,
      )
    }
    const late = output.subarray(24000)
    expect(peak(late)).toBeGreaterThan(0.01)
    expect(late.reduce((max, v, i) => (i ? Math.max(max, Math.abs(v - late[i - 1])) : 0), 0)).toBeLessThan(0.05)
  })

  it('start a slack string too high, and let it get to its pitch', () => {
    const { output } = play('string', { structure: 0 }, 1.6)
    const early = [0, 200].map((cents) => at(output.subarray(0, 4800), (HZ / 10) * 2 ** (cents / 1200), 4800))
    expect(early[1]).toBeGreaterThan(early[0])
    const late = [-10, 0, 10].map((cents) => at(output.subarray(28000), HZ * 2 ** (cents / 1200)))
    expect(late.indexOf(Math.max(...late))).toBe(1)
  })

  it('keep a string about as loud, whatever it is', () => {
    for (const hz of [131, 262, 523]) {
      const levels = [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1].map((structure) => {
        // the mean of several plucks, as each is other noise
        const plucks = Array.from({ length: 8 }, () => play('string', { hz, structure, position: 0.2 }, 0.15).output)
        const power = plucks.reduce((sum, x) => sum + x.reduce((sum, v) => sum + v * v, 0) / x.length, 0) / 8
        return 10 * Math.log10(power)
      })
      expect(Math.max(...levels) - Math.min(...levels), String(hz)).toBeLessThan(9)
    }
  })

  it('buzz in tune when a string is slack, for as long as the note is loud', () => {
    // several plucks, as each is other noise
    const highs = (structure: number) =>
      Array.from({ length: 4 }, () => play('string', { hz: 131, structure, damping: 0.7 }, 1.6).output.subarray(24000))
        .map((x) => [10, 12, 14, 16].reduce((sum, n) => sum + at(x, 131 * n), 0) / at(x, 131))
        .reduce((sum, x) => sum + x, 0)
    expect(highs(0)).toBeGreaterThan(3 * highs(0.5))
    const { output } = play('string', { hz: 220, structure: 0, brightness: 0.8 }, 1.7)
    const tuned = [-10, -5, 0, 5, 10].map((c) => at(output.subarray(30000), 220 * 2 ** (c / 1200)))
    expect(tuned.indexOf(Math.max(...tuned))).toBe(2)
  })

  it('always end, also when they buzz', () => {
    for (const [hz, structure] of [
      [220, 0],
      [440, 0],
      [440, 0.1],
    ]) {
      const { output } = play('string', { hz, structure, brightness: 1, damping: 1 }, 12)
      const [early, late] = [1, 11].map((from) => peak(output.subarray(from * 48000, (from + 1) * 48000)))
      expect(late, [hz, structure].join()).toBeLessThan(0.3 * early)
    }
  })

  it('fade as well when the pitch moves as fast as a sound', () => {
    for (const model of ['string', 'sympathetic'] as const) {
      const cents = (t: number) => 2400 * Math.sin(2 * Math.PI * 700 * t)
      const { output } = play(model, { cents, structure: 0.5 }, 2)
      expect(peak(output.subarray(0, 9600)), model).toBeGreaterThan(0.05)
      expect(peak(output.subarray(-9600)), model).toBeLessThan(0.001)
    }
  })

  it('change without a click while a string rings', () => {
    const run = createResonator(48000, 0, 'string', PARTS)
    const output = new Float32Array(BLOCK * 750)
    for (let i = 0; i < output.length; i += BLOCK) {
      const structure = Math.min(1, Math.max(0, (i / 48000 - 0.5) * 2))
      const settings = { structure, brightness: 0.3, damping: 0.8, position: 0.3, level: 1 }
      const block = output.subarray(i, i + BLOCK)
      run(undefined as never, [block], { ...settings, frequency: [110], detune: [0], glide: [0] }, i)
    }
    const steepest = (x: Float32Array) => x.reduce((max, v, i) => (i ? Math.max(max, Math.abs(v - x[i - 1])) : 0), 0)
    expect(peak(output.subarray(24000))).toBeGreaterThan(0.01)
    expect(steepest(output.subarray(24000))).toBeLessThan(0.1)
  })

  it('bend with the detune', () => {
    const { output } = play('string', { cents: 700 }, 1.01)
    expect(at(output, HZ * 2 ** (7 / 12))).toBeGreaterThan(20 * at(output, HZ))
  })

  it('have the partials of what they are made of', () => {
    const { output } = play('modal', { structure: 0.78, brightness: 0.8 }, 1.01)
    const near = (ratio: number) =>
      Math.max(...Array.from({ length: 41 }, (_, i) => at(output, HZ * ratio * (0.96 + i * 0.002))))
    for (const ratio of [2.76, 5.4]) expect(near(ratio)).toBeGreaterThan(20 * near((ratio * 2) / 3)) // those of a bar
  })

  it('sound hollow when struck in the middle', () => {
    for (const model of ['modal', 'string'] as const) {
      // each burst is other noise, so take a few
      const plucks = Array.from({ length: 8 }, () => play(model, { position: 0.5, brightness: 0.9 }, 1.01).output)
      const total = (n: number) => plucks.reduce((sum, output) => sum + at(output, n * HZ), 0)
      expect(total(3)).toBeGreaterThan(5 * total(2))
    }
  })

  it('ring for longer with more damping, and tell when it is over', () => {
    for (const model of MODELS) {
      const [short, long] = [0, 0.4].map((damping) => play(model, { damping }, 20).over)
      expect(long).toBeGreaterThan(1.5 * short)
      if (model !== 'sympathetic') expect(short).toBeLessThan(0.3)
      expect(long).toBeLessThan(20)
    }
  })

  it('are about as loud with any setting', () => {
    for (const model of MODELS)
      for (const hz of [55, 440, 1760])
        for (const structure of [0, 0.3, 0.7, 1])
          for (const [brightness, position] of [
            [0, 0.3],
            [0.4, 0],
            [0.3, 0.5],
            [1, 0.3],
          ]) {
            const loud = peak(play(model, { hz, structure, brightness, position }, 0.3).output)
            expect(loud, [model, hz, structure, brightness].join()).toBeGreaterThan(0.003)
            expect(loud, [model, hz, structure, brightness].join()).toBeLessThan(0.65)
          }
  })

  it('start at the sample they have to', () => {
    for (const model of MODELS) {
      const { output } = play(model, {}, 0.1, 48000, 1000)
      expect(peak(output.subarray(0, 1000))).toBe(0)
      expect(peak(output.subarray(1000, 1500))).toBeGreaterThan(0.01)
    }
  })

  it('tune the strings that ring along to the note', () => {
    expect(tuneStrings(0.4).map((x) => Math.round(x) + 0)).toEqual([0, 0, 7, 7, 12, 0, 0, 7])
  })
})
