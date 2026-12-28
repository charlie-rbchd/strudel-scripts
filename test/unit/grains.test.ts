import { afterEach, describe, expect, it, vi } from 'vitest'
import * as parts from '../../src/effects/grain-parts'
import {
  createGrains,
  GRAIN_CONTROLS,
  grainDefault,
  type GrainSettings,
  type GrainValues,
} from '../../src/effects/grains'
import { RATE } from './voice'

const BLOCK = 128
const CYCLE = 1 // second
const DEFAULTS = {
  ...Object.fromEntries(GRAIN_CONTROLS.map((name) => [name, grainDefault(name)])),
  cycle: CYCLE,
  origin: 0,
  open: 1,
  playing: 1,
} as GrainSettings
type Settings = Partial<GrainSettings>
const run = (input: Float32Array[], settings: Settings | ((time: number) => Settings)) => {
  const play = createGrains(RATE, parts)
  const output = [0, 1].map(() => new Float32Array(input[0].length))
  const part = (i: number) => (x: Float32Array) => x.subarray(i, i + BLOCK)
  for (let i = 0; i + BLOCK <= input[0].length; i += BLOCK) {
    const now = typeof settings === 'function' ? settings(i / RATE) : settings
    play(input.map(part(i)), output.map(part(i)), { ...DEFAULTS, ...now }, i)
  }
  return output
}
const sound = (seconds: number, fn: (time: number, i: number) => number) =>
  Float32Array.from({ length: Math.floor((seconds * RATE) / BLOCK) * BLOCK }, (_, i) => fn(i / RATE, i))
const sine = (seconds: number, hz: number, until = Infinity) =>
  sound(seconds, (t) => (t < until ? 0.3 * Math.sin(2 * Math.PI * hz * t) : 0))
const between = (x: Float32Array, from: number, to: number) => x.subarray(from * RATE, to * RATE)
const rms = (x: Float32Array) => Math.sqrt(x.reduce((sum, v) => sum + v * v, 0) / x.length)
const steepest = (x: Float32Array) => x.reduce((max, v, i) => (i ? Math.max(max, Math.abs(v - x[i - 1])) : 0), 0)
// how much there is of a frequency
const level = (x: Float32Array, hz: number) => {
  let [re, im] = [0, 0]
  x.forEach((v, i) => {
    re += v * Math.cos((2 * Math.PI * hz * i) / RATE)
    im += v * Math.sin((2 * Math.PI * hz * i) / RATE)
  })
  return (2 * Math.hypot(re, im)) / x.length
}
const WET = { grains: 1, graindensity: 8, grainsize: 0.25 }

describe('the grains', () => {
  afterEach(() => vi.restoreAllMocks())

  it('let the sound pass as it is at 0', () => {
    const input = [sine(1, 440), sine(1, 300)]
    expect(run(input, { grains: 0 })).toEqual(input)
  })

  it('start on the beat, each with a piece of what was heard', () => {
    // a click at the start of each quarter, and grains that are shorter than the time between them
    const clicks = sound(3, (_, i) => (i % (RATE / 4) === 0 ? 1 : 0))
    const [left] = run([clicks, clicks], { ...WET, graindensity: 4, grainsize: 0.1, graintime: 0.26, grainshape: 0 })
    const heard = [...between(left, 1, 3)].flatMap((x, i) => (Math.abs(x) > 0.1 ? [i / RATE] : []))
    expect(heard.length).toBeGreaterThan(0)
    // each grain starts just before the click of the quarter before
    for (const time of heard) expect((time * 4) % 1).toBeLessThan(0.1)
  })

  it('are about as loud as the sound itself, however many there are', () => {
    let seed = 1
    vi.spyOn(Math, 'random').mockImplementation(() => (seed = (seed * 16807) % 2147483647) / 2147483647)
    const input = sound(8, (t) => 0.2 * Math.sin(2 * Math.PI * 220 * t) + 0.1 * Math.sin(2 * Math.PI * 331 * t))
    for (const settings of [
      { graindensity: 8, grainsize: 0.5 },
      { graindensity: 64, grainsize: 1 }, // all of the same moment
      { graindensity: 64, grainsize: 1, grainjitter: 1 },
      { graindensity: 8, grainsize: 0.5, grainshape: 0 }, // without a fade
    ]) {
      const [left] = run([input, input], { grains: 1, ...settings })
      const louder = 20 * Math.log10(rms(between(left, 2, 8)) / rms(between(input, 2, 8)))
      expect(Math.abs(louder)).toBeLessThan(4)
    }
  })

  it('keep their shape', () => {
    // one at a time, of a sound that stays the same
    const [left] = run([sound(4, () => 0.2)], { grains: 1, graindensity: 2, grainsize: 0.2, grainshape: 0.75 })
    const grain = between(left, 2, 2.2)
    const highest = Math.max(...grain)
    const wide = grain.filter((v) => v > highest / 2).length / grain.length
    expect(wide).toBeGreaterThan(0.4) // half as wide as it is long, as a bell is
    expect(wide).toBeLessThan(0.6)
  })

  it('go up and down in pitch', () => {
    for (const [semitones, hz] of [
      [12, 880],
      [-12, 220],
      [7, 440 * 2 ** (7 / 12)],
    ]) {
      const [left] = run([sine(4, 440)], { ...WET, graindensity: 1, grainsize: 0.5, grainpitch: semitones })
      const heard = between(left, 2.1, 2.4) // a single grain, since several can cancel each other out
      expect(level(heard, hz)).toBeGreaterThan(4 * level(heard, 440))
    }
  })

  it('play backwards with a size below 0', () => {
    // it gets higher, so backwards it gets lower
    const rises = sound(4, (t) => 0.3 * Math.sin(2 * Math.PI * (300 * t + 100 * t * t)))
    const crossings = (x: Float32Array) => x.reduce((n, v, i) => n + (i && x[i - 1] <= 0 && v > 0 ? 1 : 0), 0)
    const pitches = (grainsize: number) => {
      const [left] = run([rises], { grains: 1, graindensity: 1, grainsize, graintime: 0.6, grainshape: 0 })
      return [crossings(between(left, 2.02, 2.22)), crossings(between(left, 2.25, 2.45))]
    }
    const [first, second] = pitches(0.5)
    expect(second).toBeGreaterThan(first)
    const [start, end] = pitches(-0.5)
    expect(end).toBeLessThan(start)
  })

  it('are as long ago as the time says', () => {
    const [left] = run([sine(4, 440, 1)], { ...WET, graintime: 1, grainshape: 0 })
    expect(rms(between(left, 0.1, 0.9))).toBeLessThan(0.001)
    expect(rms(between(left, 1.4, 1.9))).toBeGreaterThan(0.05)
    expect(rms(between(left, 2.6, 4))).toBeLessThan(0.001)
  })

  it('keep playing what they have when frozen, until the track is muted', () => {
    const input = [sine(8, 440, 2)]
    const frozen = (time: number) => ({ ...WET, graintime: 0.25, grainfreeze: time > 1.5 ? 1 : 0 })
    const [left] = run(input, frozen)
    expect(level(between(left, 6, 8), 440)).toBeGreaterThan(0.05)
    expect(steepest(between(left, 2, 8))).toBeLessThan(0.1)
    const [muted] = run(input, (time) => ({ ...frozen(time), open: time > 5 ? 0 : 1 }))
    expect(rms(between(muted, 5.1, 8))).toBe(0)
  })

  it('freeze once there is something, when it begins just before', () => {
    const [left] = run([sine(4, 440)], (t) => ({ ...WET, graintime: 0.5, grainfreeze: t > 0.01 ? 1 : 0 }))
    expect(level(between(left, 2, 4), 440)).toBeGreaterThan(0.05)
  })

  it('freeze once there is something, when that is on from the start or after a stop', () => {
    const settings = { ...WET, graintime: 0.5, grainfreeze: 1 }
    const [first] = run([sound(6, (t) => (t > 1 && t < 2 ? 0.3 * Math.sin(2 * Math.PI * 440 * t) : 0))], settings)
    expect(level(between(first, 4, 6), 440)).toBeGreaterThan(0.05)
    // stopped between 1 and 1.2 s, too short for the recording to run out
    const input = [
      sound(6, (t) =>
        t < 1 ? 0.3 * Math.sin(2 * Math.PI * 440 * t) : t < 1.2 ? 0 : 0.3 * Math.sin(2 * Math.PI * 1000 * t),
      ),
    ]
    const [again] = run(input, (t) => ({
      ...settings,
      playing: t > 1 && t < 1.2 ? 0 : 1,
      grainfreeze: t > 1 && t < 1.2 ? 0 : 1,
    }))
    expect(level(between(again, 4, 6), 1000)).toBeGreaterThan(0.05)
    expect(level(between(again, 4, 6), 440)).toBeLessThan(0.005)
  })

  it('stay within full scale with a lot of feedback', () => {
    const input = [sine(8, 220).map((v) => 2 * v)]
    const [left] = run(input, { ...WET, graindensity: 20, grainjitter: 1, graintime: 0.25, grainfeedback: 1 })
    expect(between(left, 3, 8).reduce((max, v) => Math.max(max, Math.abs(v)), 0)).toBeLessThan(1)
  })

  it('climb with feedback, and never get out of hand', () => {
    const settings = { ...WET, grainpitch: 12, graintime: 0.25 }
    const heard = (grainfeedback: number) => between(run([sine(6, 220)], { ...settings, grainfeedback })[0], 4, 6)
    expect(level(heard(0.7), 880)).toBeGreaterThan(5 * level(heard(0), 880))
    const loud = run([sine(20, 220)], { ...settings, grainpitch: 0, graindensity: 64, grainfeedback: 1 })
    expect(Math.max(...loud.map((x) => x.reduce((max, v) => Math.max(max, Math.abs(v)), 0)))).toBeLessThan(2.5)
  })

  it('shimmer when the reverb goes around with them, and die away', () => {
    const input = [sine(16, 220, 1)]
    const settings = { grains: 0.5, grainpitch: 12, grainjitter: 1, graintime: 0.25, grainfeedback: 0.6 }
    const total = (grainroom: number) => {
      let seed = 1
      vi.spyOn(Math, 'random').mockImplementation(() => (seed = (seed * 16807) % 2147483647) / 2147483647)
      return run(input, { ...settings, grainroom })[0]
    }
    const [plain, shimmer] = [0, 0.8].map(total)
    const climbed = (x: Float32Array) => level(between(x, 3, 5), 880) / level(between(x, 0.5, 1), 220)
    expect(climbed(shimmer)).toBeGreaterThan(5 * climbed(plain))
    expect(rms(between(shimmer, 13, 16))).toBeLessThan(0.001)
  })

  it('stay in hand with everything going around in the largest room', () => {
    for (const grainpitch of [0, 12]) {
      const settings = { ...WET, grainpitch, graintime: 0.25, grainfeedback: 1, grainroom: 1 }
      const [left] = run([sine(16, 220, 8)], settings)
      expect(left.reduce((max, v) => Math.max(max, Math.abs(v)), 0)).toBeLessThan(2.5)
    }
  })

  it('fall apart as they play while frozen, the highs first', () => {
    let seed = 1 // what falls off is random, so the same each time here
    vi.spyOn(Math, 'random').mockImplementation(() => (seed = (seed * 16807) % 2147483647) / 2147483647)
    const input = [sound(24, (t) => 0.15 * (Math.sin(2 * Math.PI * 320 * t) + Math.sin(2 * Math.PI * 6000 * t)))]
    for (const grainpitch of [0, 12, -12]) {
      const heard = (grainwear: number) => {
        const [left] = run(input, (time) => ({
          ...{ ...WET, graintime: 0.5, grainpitch, grainwear },
          grainfreeze: time > 1.5 ? 1 : 0,
        }))
        expect(steepest(between(left, 2, 24))).toBeLessThan(0.6)
        const [start, end] = [between(left, 1.6, 2.6), between(left, 23, 24)]
        const kept = (hz: number) => level(end, hz * 2 ** (grainpitch / 12)) / level(start, hz * 2 ** (grainpitch / 12))
        return { lows: kept(320), highs: kept(6000), all: rms(end) / rms(start) }
      }
      const [fresh, worn] = [heard(0), heard(1)]
      expect(fresh.all).toBeCloseTo(1, 1)
      expect(worn.highs).toBeLessThan(0.1)
      expect(worn.lows).toBeGreaterThan(worn.highs * 2)
      expect(worn.all).toBeLessThan(0.7)
    }
  })

  it('get duller each time around with wear', () => {
    const heard = (grainwear: number) => {
      const input = [sound(6, (t) => (t < 1 ? 0.3 * Math.sin(2 * Math.PI * 5000 * t) : 0))]
      return rms(between(run(input, { ...WET, graintime: 0.5, grainfeedback: 0.6, grainwear })[0], 3, 5))
    }
    expect(heard(1)).toBeLessThan(0.3 * heard(0))
  })

  it('spread out with some randomness, and stay in the middle without', () => {
    const width = (settings: Settings) => {
      const [left, right] = run([sine(4, 440)], { ...WET, graindensity: 16, ...settings })
      return rms(left.map((x, i) => x - right[i])) / rms(left)
    }
    expect(width({})).toBeLessThan(0.001)
    expect(width({ grainjitter: 1 })).toBeGreaterThan(0.1)
  })

  it('are about as loud as the sound itself, however many there are', () => {
    let seed = 1
    const noise = sound(6, () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 0.3)
    for (const [graindensity, grainsize] of [
      [8, 0.25],
      [32, 0.25],
      [64, 1],
    ] as const)
      for (const amount of [0.5, 1]) {
        const settings = { grains: amount, graindensity, grainsize, graintime: 0.5, grainjitter: 1 }
        const ratio = rms(between(run([noise], settings)[0], 3, 6)) / rms(noise)
        expect(ratio).toBeGreaterThan(0.6)
        expect(ratio).toBeLessThan(1.8)
      }
  })

  it('never play what they have not recorded, at any setting', () => {
    const input = [sine(6, 440)]
    for (const grainpitch of [-24, 0, 24])
      for (const grainsize of [-4, 0.01, 4])
        for (const graintime of [0, 100]) {
          const [left] = run(input, { ...WET, grainpitch, grainsize, graintime, graindensity: 32 })
          expect(left.every(Number.isFinite)).toBe(true)
          expect(steepest(left)).toBeLessThan(0.5)
        }
  })

  it('have a reverb that rings, and dies away', () => {
    const [left, right] = run([sine(12, 440, 0.5)], { grains: 0, grainroom: 0.7 })
    expect(rms(between(left, 0.8, 1.2))).toBeGreaterThan(0.005)
    expect(rms(between(right, 0.8, 1.2))).toBeGreaterThan(0.005)
    expect(rms(between(left, 11, 12))).toBeLessThan(0.0001)
  })

  it('do not fire for each step that a turning knob skips', () => {
    let count = 0
    const counting = {
      ...parts,
      createEnvelope: (...args: Parameters<typeof parts.createEnvelope>) => (count++, parts.createEnvelope(...args)),
    }
    const play = createGrains(RATE, counting)
    const [left, right] = [new Float32Array(BLOCK), new Float32Array(BLOCK)]
    for (let i = 0; i < 2 * RATE; i += BLOCK)
      play([left], [left, right], { ...DEFAULTS, ...WET, graindensity: 8 + (8 * i) / RATE, origin: 0 }, i + 100 * RATE)
    expect(count).toBeLessThan(60)
    expect(count).toBeGreaterThan(20)
  })

  describe('with a value for each', () => {
    const list = (values: GrainValues['values'], more: Partial<GrainValues> = {}): GrainValues => ({
      at: 0,
      from: 0,
      density: 4,
      values,
      ...more,
    })
    const settings = { ...DEFAULTS, grains: 1, graindensity: 4, grainsize: 0.2 }
    // a sine through the grains, with messages that they get at a time in seconds
    const play = (seconds: number, messages: [at: number, message: GrainValues | { again: true }][]) => {
      const asked: { grain: number; density: number }[] = []
      const grains = createGrains(RATE, parts, (message) => asked.push(message))
      const input = sine(seconds, 440)
      const output = new Float32Array(input.length)
      for (let i = 0; i + BLOCK <= input.length; i += BLOCK) {
        while (messages.length && messages[0][0] <= i / RATE) grains.receive(messages.shift()![1])
        const block = input.subarray(i, i + BLOCK)
        grains([block, block], [output.subarray(i, i + BLOCK), new Float32Array(BLOCK)], settings, i)
      }
      return { output, asked }
    }
    // how much higher the grain is that starts at a beat, in semitones
    const heard = (x: Float32Array, beat: number) => {
      const grain = between(x, beat / 4 + 0.05, beat / 4 + 0.15)
      const all = [0, 7, 12]
      return all.reduce((a, b) => (level(grain, 440 * 2 ** (b / 12)) > level(grain, 440 * 2 ** (a / 12)) ? b : a))
    }

    it('take them in turn, by their place on the beat', () => {
      const { output } = play(4, [[0, list({ grainpitch: [0, 7, 12] })]])
      expect([6, 7, 8, 9, 10, 11].map((beat) => heard(output, beat))).toEqual([0, 7, 12, 0, 7, 12])
    })

    it('change at the time that was given, and go back to a single one', () => {
      const { output } = play(5, [
        [0, list({ grainpitch: [12] })],
        [1, list({ grainpitch: [7] }, { at: 2 })],
        [2.5, list({}, { at: 3 })],
      ])
      expect([6, 7, 8, 9, 12, 13].map((beat) => heard(output, beat))).toEqual([12, 12, 7, 7, 0, 0])
    })

    it('ask for more before they run out, when there are more in a cycle, and when told to', () => {
      const long = Array.from({ length: 12 }, () => 0)
      expect(play(1.4, [[0, list({ grainpitch: long })]]).asked).toEqual([])
      expect(play(3, [[0, list({ grainpitch: long })]]).asked).toEqual([{ grain: 7, density: 4 }]) // once
      expect(play(1, [[0, list({ grainpitch: long }, { density: 8 })]]).asked).toEqual([{ grain: 0, density: 4 }])
      const again = play(1.4, [
        [0, list({ grainpitch: long })],
        [1.1, { again: true }],
      ])
      expect(again.asked).toEqual([{ grain: 4, density: 4 }])
      expect(play(3, [[0, { again: true }]]).asked).toEqual([])
    })

    it('play the pieces of a frozen sound in any order', () => {
      const tones = [300, 500, 700, 900] // one for each quarter of a second
      const input = sound(4, (t) => 0.3 * Math.sin(2 * Math.PI * tones[Math.floor(t * 4) % 4] * t))
      const grains = createGrains(RATE, parts)
      grains.receive(list({ graintime: [0.25, 0.75, 0.5, 1] }))
      const output = new Float32Array(input.length)
      for (let i = 0; i + BLOCK <= input.length; i += BLOCK) {
        const block = input.subarray(i, i + BLOCK)
        const settings = { ...DEFAULTS, grains: 1, graindensity: 4, grainsize: 0.25, grainshape: 0 }
        const now = { ...settings, grainfreeze: i / RATE >= 2 ? 1 : 0 }
        grains([block, block], [output.subarray(i, i + BLOCK), new Float32Array(BLOCK)], now, i)
      }
      const heard = [12, 13, 14, 15].map((beat) => {
        const piece = between(output, beat / 4 + 0.05, beat / 4 + 0.2)
        return tones.reduce((a, b) => (level(piece, b) > level(piece, a) ? b : a))
      })
      expect(heard).toEqual([900, 500, 700, 300])
    })
  })
})
