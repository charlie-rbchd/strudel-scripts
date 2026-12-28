import { describe, expect, it, vi } from 'vitest'
import {
  createBody,
  createFilter,
  createModes,
  createResonator,
  createString,
  mixStrings,
  type Model,
  type ResonatorParams,
  tuneStrings,
} from '../../src/synths/resonator'

const PARTS = { createFilter, createModes, createString, tuneStrings, mixStrings, createBody }
const BLOCK = 128
const HZ = 220
interface Settings {
  hz?: number
  cents?: number
  structure?: number
  brightness?: number
  damping?: number
  position?: number
}
const play = (model: Model, { hz = HZ, cents = 0, ...rest }: Settings = {}, seconds = 1, rate = 48000, start = 0) => {
  const run = createResonator(rate, start, model, PARTS)
  const output = new Float32Array(Math.ceil((seconds * rate) / BLOCK) * BLOCK)
  let over = Infinity // seconds
  for (let i = 0; i < output.length && over === Infinity; i += BLOCK) {
    const params = { structure: 0.25, brightness: 0.5, damping: 0.8, position: 0.3, level: 1, glide: [0], ...rest }
    run.call(
      { port: { postMessage: () => void (over = i / rate) } },
      [],
      [output.subarray(i, i + BLOCK)],
      { ...params, frequency: [hz], detune: [cents] } satisfies ResonatorParams,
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
      ...[0.1, 0.25, 0.4, 0.6, 0.8, 0.9].flatMap((x): [Model, number, number, number][] => [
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

  it('keep the partials of a string in harmony, but the high ones of a piano a little sharp', () => {
    for (const structure of [0.2, 0.4, 0.6, 0.8, 1])
      for (const partial of [2, 4, 10]) {
        const { output } = play('string', { structure, brightness: 1, position: 0.3 }, 1.01)
        const cents = Array.from({ length: 61 }, (_, i) => 2 * i - 60)
        const levels = cents.map((c) => at(output, HZ * partial * 2 ** (c / 1200)))
        const off = cents[levels.indexOf(Math.max(...levels))]
        const isSharp = partial === 10 && (structure === 0.6 || structure === 0.8)
        expect(off, [structure, partial].join()).toBeGreaterThan(isSharp ? 5 : -6)
        expect(off, [structure, partial].join()).toBeLessThan(isSharp ? 16 : 6)
      }
  })

  it('go from one kind of string to the next, without jumps', () => {
    const [sitar, steel, nylon, felt, grand, twelve] = [0, 0.2, 0.4, 0.6, 0.8, 1].map(mixStrings)
    expect(sitar.buzz).toBe(1)
    for (const name of ['buzz', 'hammer', 'pair', 'octave'] as const) expect(steel[name]).toBeCloseTo(0)
    for (const { pick } of [steel, twelve]) expect(pick).toBeCloseTo(0.95)
    expect(nylon.body).toBeGreaterThan(1)
    for (const { hammer, pick, octave } of [felt, grand]) {
      expect(hammer).toBeCloseTo(1)
      expect(pick + octave).toBeCloseTo(0)
    }
    expect(grand.hard).toBeGreaterThan(felt.hard + 1)
    expect(twelve.octave).toBeCloseTo(0.5)
    const names = ['buzz', 'hammer', 'pick', 'hard', 'tone', 'ring', 'pair', 'octave', 'body'] as const
    for (let x = 0; x < 1; x += 0.01)
      for (const name of names) expect(Math.abs(mixStrings(x + 0.01)[name] - mixStrings(x)[name])).toBeLessThan(0.25)
  })

  it('start the highs of a steel string softer than its lows, and let them last, as with a pick', () => {
    const levels = (structure: number) => {
      const plucks = Array.from({ length: 6 }, () => play('string', { hz: 131, structure, position: 0.2 }, 1.01).output)
      const total = (n: number) => plucks.reduce((sum, x) => sum + at(x, 131 * n), 0)
      return [1, 2, 3].reduce((sum, n) => sum + total(n), 0) / [20, 21, 22].reduce((sum, n) => sum + total(n), 0)
    }
    expect(levels(0.2)).toBeGreaterThan(4)
    expect(levels(0.2)).toBeLessThan(levels(0.4) / 10)
  })

  it('pluck the second strings of a 12-string later', () => {
    // what is before that is a single string, so both start the same way
    const noise = vi.spyOn(Math, 'random').mockReturnValue(0.5)
    const { output } = play('string', { hz: 131, structure: 1 }, 0.1)
    noise.mockRestore()
    const loud = (from: number, to: number) => peak(output.subarray(from * 48, to * 48))
    expect(loud(8, 9)).toBeGreaterThan(1.3 * loud(6.5, 7.5))
  })

  it('swell as a piano, and start at once when plucked', () => {
    const start = (structure: number) => {
      const { output } = play('string', { hz: 262, structure, position: 0.2 }, 0.2)
      return peak(output.subarray(0, 48)) / peak(output)
    }
    for (const piano of [0.6, 0.8]) expect(start(piano)).toBeLessThan(0.4)
    expect(start(0.2)).toBeGreaterThan(0.6)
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

  it('buzz in tune on a sitar, for as long as the note is loud', () => {
    // several plucks, as each is other noise
    const highs = (structure: number) =>
      Array.from({ length: 4 }, () => play('string', { hz: 131, structure, damping: 0.7 }, 1.6).output.subarray(24000))
        .map((x) => [10, 12, 14, 16].reduce((sum, n) => sum + at(x, 131 * n), 0) / at(x, 131))
        .reduce((sum, x) => sum + x, 0)
    expect(highs(0)).toBeGreaterThan(3 * highs(0.2))
    const { output } = play('string', { hz: 220, structure: 0, brightness: 0.8 }, 1.01)
    const tuned = [-10, -5, 0, 5, 10].map((c) => at(output, 220 * 2 ** (c / 1200)))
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

  it('clack as a toy piano at the end of the structure, and only there', () => {
    // what differs between two notes is the noise of the hammer
    const clack = (structure: number) => {
      const [a, b] = [0, 1].map(() => play('modal', { hz: 523, structure, brightness: 0.4 }, 0.2).output)
      return a.map((x, i) => x - b[i])
    }
    expect(peak(clack(0.78))).toBe(0)
    const toy = clack(1)
    expect(peak(toy)).toBeGreaterThan(0.03)
    expect(peak(toy.subarray(4800))).toBeLessThan(0.1 * peak(toy))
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
