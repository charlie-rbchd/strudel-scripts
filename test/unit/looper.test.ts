import { describe, expect, it } from 'vitest'
import * as parts from '../../src/effects/grain-parts'
import { createGrains, GRAIN_CONTROLS, grainDefault, type GrainSettings } from '../../src/effects/grains'
import type { Layer } from '../../src/effects/loops'
import { createLoop } from '../../src/effects/loop'
import { createReel, type ReelMessage } from '../../src/effects/reel'
import { RATE } from './voice'

const BLOCK = 128
type Settings = Partial<GrainSettings>
// a loop of a second, unless the test says otherwise
const DEFAULTS = {
  ...Object.fromEntries(GRAIN_CONTROLS.map((name) => [name, grainDefault(name)])),
  looptime: 1,
  cycle: 1,
  origin: 0,
  open: 1,
  playing: 1,
  latency: 0,
} as GrainSettings
const answers: object[] = []
const layers: (Layer | null)[] = [] // that it told about
// `messages` has what it gets at which time, or only the times at which the last layer is undone
type Message = [time: number, message: { undo: true } | ReelMessage]
const run = (
  input: Float32Array,
  settings: Settings | ((time: number) => Settings),
  messages: (number | Message)[] = [],
) => {
  answers.length = layers.length = 0
  const waiting = messages.map((x): Message => (typeof x === 'number' ? [x, { undo: true }] : x))
  const play = createGrains(RATE, { ...parts, createLoop, createReel }, (message) => {
    if ('layer' in message) layers.push(message.layer)
    else answers.push(message)
  })
  const output = [0, 1].map(() => new Float32Array(input.length))
  for (let i = 0; i < input.length; i += BLOCK) {
    const now = typeof settings === 'function' ? settings(i / RATE) : settings
    while (waiting.length && i / RATE >= waiting[0][0]) play.receive(waiting.shift()![1])
    const part = (x: Float32Array) => x.subarray(i, i + BLOCK)
    play([part(input)], output.map(part), { ...DEFAULTS, ...now }, i)
  }
  return output[0]
}
const sound = (seconds: number, fn: (time: number) => number) =>
  Float32Array.from({ length: Math.ceil((seconds * RATE) / BLOCK) * BLOCK }, (_, i) => fn(i / RATE))
// short notes that start at these times
const notes = (seconds: number, times: number[], level = 0.2) =>
  sound(seconds, (t) =>
    times.some((from) => t >= from && t < from + 0.1) ? level * Math.sin(2 * Math.PI * 500 * t) : 0,
  )
const rms = (x: Float32Array) => Math.sqrt(x.reduce((sum, v) => sum + v * v, 0) / x.length)
const peak = (x: Float32Array) => x.reduce((max, v) => Math.max(max, Math.abs(v)), 0)
// how loud the note that starts at a time is, compared to a new one
const at = (x: Float32Array, time: number) =>
  rms(x.subarray((time + 0.01) * RATE, (time + 0.09) * RATE)) / (0.2 * Math.SQRT1_2)

describe('looper', () => {
  it('passes the sound as it is at 0, also when it is loud', () => {
    const input = notes(2, [0, 0.5, 1], 1.5)
    expect(run(input, { looper: 0 })).toEqual(input)
  })

  it('keeps all of it at 1, and adds what is new', () => {
    const output = run(notes(9, [0, 1.25, 2.5]), { looper: 1 })
    expect(at(output, 1)).toBeCloseTo(1, 1)
    for (const time of [8, 8.25, 8.5]) expect(at(output, time)).toBeCloseTo(1, 1)
    expect(at(output, 8.75)).toBeLessThan(0.001)
    expect(at(output, 0.25)).toBeLessThan(0.001)
  })

  it('loses a part of the old sound each time around', () => {
    const output = run(notes(5, [0]), { looper: 0.5 })
    for (const n of [1, 2, 3]) expect(at(output, n)).toBeCloseTo(0.5 ** n, 1)
  })

  it('can be softer than what is new, without fading any faster', () => {
    const output = run(notes(6, [0, 3.5]), (t) => ({ looper: 1, looplevel: t < 4.2 ? 0.5 : 1 }))
    for (const n of [1, 2, 3, 4]) expect(at(output, n)).toBeCloseTo(0.5, 1)
    expect(at(output, 3.5)).toBeCloseTo(1, 1)
    expect(at(output, 5)).toBeCloseTo(1, 1)
    expect(peak(run(notes(4, [0]), { looper: 1, looplevel: 0 }).subarray(0.5 * RATE))).toBe(0)
  })

  it('stays on the beat, to the sample', () => {
    const input = new Float32Array(8 * BLOCK * Math.ceil(RATE / BLOCK))
    input[100] = 0.5
    const output = run(input, { looper: 1, cycle: 0.4, looptime: 2 })
    const loudest = (from: number) => {
      const part = Array.from(output.subarray(from, from + RATE / 2), Math.abs)
      return from + part.indexOf(Math.max(...part))
    }
    expect(loudest(5 * 0.8 * RATE)).toBe(100 + 5 * 0.8 * RATE)
  })

  it('plays what came before it was turned up', () => {
    const output = run(notes(2, [0.5]), (t) => ({ looper: t < 1.2 ? 0 : 1 }))
    expect(at(output, 1.5)).toBeCloseTo(1, 1)
  })

  it('is empty after one time around at 0', () => {
    const output = run(notes(5, [0.5]), (t) => ({ looper: t > 2 && t < 3.1 ? 0 : 1 }))
    expect(at(output, 1.5)).toBeCloseTo(1, 1)
    expect(peak(output.subarray(2.1 * RATE))).toBeLessThan(0.001)
  })

  it('does not get too loud when the same thing piles up', () => {
    const input = sound(20, (t) => 0.5 * Math.sin(2 * Math.PI * 100 * t))
    const output = run(input, { looper: 1 })
    expect(peak(output)).toBeLessThan(1.05)
    expect(peak(output.subarray(19 * RATE))).toBeGreaterThan(0.8)
  })

  it('does not pile up an offset', () => {
    const input = sound(20, (t) => 0.2 + 0.01 * Math.sin(2 * Math.PI * 500 * t))
    const output = run(input, { looper: 1 }).subarray(19 * RATE)
    expect(output.reduce((sum, x) => sum + x, 0) / output.length).toBeLessThan(0.3)
  })

  it('goes to another length without a click', () => {
    const input = sound(3, (t) => (t < 1.5 ? 0.3 * Math.sin(2 * Math.PI * 100 * t) : 0))
    const output = run(input, (t) => ({ looper: 1, looptime: t < 2.2025 ? 1 : 0.755 }))
    const steps = output.subarray(2.1 * RATE, 2.4 * RATE).map((x, i, all) => (i ? x - all[i - 1] : 0))
    expect(peak(steps)).toBeLessThan(0.05)
  })

  it('goes on in silence on a muted track', () => {
    const output = run(notes(5, [0]), (t) => ({ looper: 1, open: t > 1.5 && t < 3.5 ? 0 : 1 }))
    expect(peak(output.subarray(1.6 * RATE, 3.4 * RATE))).toBeLessThan(0.001)
    expect(at(output, 4)).toBeCloseTo(1, 1)
  })

  it('starts over after a stop, and hears what plays before it is needed', () => {
    const output = run(notes(8, [0, 2.05, 5.5]), (t) => {
      const playing = t < 2 || t > 5.9 ? 1 : 0
      return { looper: t > 2 && t < 5.9 ? 0 : 1, playing }
    })
    expect(at(output, 6.5)).toBeCloseTo(1, 1)
    expect(peak(output.subarray(5.7 * RATE, 6.4 * RATE))).toBeLessThan(0.001)
    const quick = run(notes(5, [0.5]), (t) => ({
      looper: t > 1 && t < 1.2 ? 0 : 1,
      playing: t > 1 && t < 1.2 ? 0 : 1,
    }))
    expect(peak(quick.subarray(1.1 * RATE))).toBeLessThan(0.001)
  })

  it('halves a loop that is too long, so that it stays in rhythm', () => {
    const output = run(notes(33, [0]), { looper: 1, looptime: 32, cycle: 2 })
    expect(at(output, 32)).toBeCloseTo(1, 1)
  })

  describe('while frozen', () => {
    const frozen = (t: number): Settings => ({ looper: 0.8, grainfreeze: t > 1.3 && t < 4.6 ? 1 : 0 })
    it('plays on without fading, takes nothing new, and stays on the beat after it', () => {
      const output = run(notes(7, [0.5, 1.05, 2.25]), frozen)
      const [first, second] = [at(output, 1.5), at(output, 2.05)]
      expect(first).toBeCloseTo(0.8, 1)
      for (const n of [1, 2, 3]) expect(at(output, n + 1.5)).toBeCloseTo(first, 1)
      for (const n of [1, 2]) expect(at(output, n + 2.05)).toBeCloseTo(second, 1)
      expect(at(output, 3.25)).toBeLessThan(0.01)
      expect(at(output, 5.5) / first).toBeCloseTo(1, 1)
      expect(at(output, 6.5) / first).toBeCloseTo(0.8, 1)
      expect(at(output, 6.8)).toBeLessThan(0.01)
    })

    it('does not click where the loop starts again', () => {
      // doesn't fit in the loop, so its end and start differ
      const input = sound(7, (t) => (t < 1.34 ? 0.3 * Math.sin(2 * Math.PI * 100.4 * t) : 0))
      const output = run(input, frozen)
      const steps = output.subarray(1.36 * RATE).map((x, i, all) => (i ? x - all[i - 1] : 0))
      expect(peak(steps)).toBeLessThan(0.02)
    })
  })

  it('puts what comes in late where it was played', () => {
    // sung at 0.5 and 1.25, and heard 60 ms later
    const input = notes(4, [0.56, 1.31])
    const wobbly = (t: number) => ({ looper: 1, latency: 0.06 + 0.001 * Math.sin(40 * t) })
    const output = run(input, wobbly)
    const start = (x: Float32Array, from: number) =>
      from + x.subarray(from * RATE).findIndex((v) => Math.abs(v) > 0.05) / RATE
    expect(start(output, 0.3)).toBeCloseTo(0.56, 2)
    expect(start(output, 1.45)).toBeCloseTo(1.5, 2)
    for (const n of [2, 3]) {
      expect(start(output, n)).toBeCloseTo(n + 0.25, 2)
      expect(start(output, n + 0.4)).toBeCloseTo(n + 0.5, 2)
      expect(at(output, n + 0.5)).toBeCloseTo(1, 1)
    }
    // the grains wait until it is there
    const grains = run(input, { ...GRAINS, latency: 0.06 })
    expect(start(grains, 0.3)).toBeCloseTo(0.57, 1)
    expect(peak(grains.subarray(0.55 * RATE, 0.7 * RATE))).toBeGreaterThan(0.1)
  })

  describe('record', () => {
    // records from each time to the next one
    const from =
      (...times: number[]) =>
      (t: number): Settings => ({ looper: 1, looprecord: times.filter((time) => t >= time).length % 2 })

    it('only adds what is played while it is on, and leaves the rest as it is', () => {
      const output = run(notes(12, [0.2, 2.25, 3.5, 6.75, 8.4]), from(2.2, 3.1, 6.7, 6.9))
      for (const time of [1.2, 2.2 - 0.95]) expect(at(output, time)).toBe(0)
      expect(at(output, 3.5)).toBeCloseTo(1, 1) // heard, but not recorded
      for (const n of [3, 5, 9, 11]) expect(at(output, n + 0.25)).toBeCloseTo(1, 1)
      for (const n of [7, 9, 11]) expect(at(output, n + 0.75)).toBeCloseTo(1, 1)
      for (const time of [4.5, 5.75, 9.4, 11.5]) expect(at(output, time)).toBeLessThan(0.01)
    })

    it('does not fade what is there while it is off', () => {
      const output = run(notes(9, [0.25]), (t) => ({ looper: 0.5, looprecord: t < 0.9 ? 1 : 0 }))
      for (const time of [1.25, 5.25, 8.25]) expect(at(output, time)).toBeCloseTo(0.5, 1)
    })

    it('stays empty, also for frozen grains, until it is on', () => {
      const input = notes(4, [0.25, 1.25])
      expect(run(input, { looper: 1, looprecord: 0, grainfreeze: 1 })).toEqual(input)
      const grains = run(input, { grains: 1, graindensity: 8, graindelay: 0.25, looprecord: 0, grainfreeze: 1 })
      expect(peak(grains)).toBe(0)
    })

    it('starts empty when it comes in while it is off, but keeps the loop when a knob brings it back', () => {
      const input = notes(4, [0.25, 1.25, 2, 2.6])
      expect(run(input, (t) => ({ looper: t < 2 ? 0 : 1, looprecord: t < 2 ? 1 : 0 }))).toEqual(input)
      const back = run(notes(6, [0.25]), (t) => ({ looper: t > 2.5 && t < 4.1 ? 0 : 1, looprecord: t < 0.9 ? 1 : 0 }))
      expect(at(back, 3.25)).toBeLessThan(0.001)
      for (const time of [2.25, 4.25, 5.25]) expect(at(back, time)).toBeCloseTo(1, 1)
    })

    it('stays empty after it was cleared, without what was there before', () => {
      const clear = (t: number) => ({ ...from(0, 1.1, 5.2, 5.8)(t), loopclear: t > 2.5 && t < 2.6 ? 1 : 0 })
      const output = run(notes(9, [0.25, 0.6, 5.3]), clear)
      expect(at(output, 2.25)).toBeCloseTo(1, 1)
      expect(peak(output.subarray(2.8 * RATE, 5.2 * RATE))).toBeLessThan(0.001)
      for (const n of [6, 8]) expect(at(output, n + 0.3)).toBeCloseTo(1, 1)
      for (const n of [6, 7]) for (const time of [0.6, 0.85]) expect(at(output, n + time)).toBeLessThan(0.01)
      expect(at(output, 7.25 - 0.1)).toBeLessThan(0.01)
      const undone = run(notes(9, [0.25, 0.6]), (t) => ({ ...clear(t), looprecord: t < 1.1 ? 1 : 0 }), [4.4])
      for (const time of [5.25, 5.6, 8.25]) expect(at(undone, time)).toBeCloseTo(1, 1)
    })

    it('can be undone from when it was turned on', () => {
      const output = run(notes(12, [2.25, 5.5, 6.7]), from(2.2, 3.1, 5.4, 7.2), [7.6])
      for (const time of [8.25, 11.25]) expect(at(output, time)).toBeCloseTo(1, 1)
      for (const time of [8.5, 8.7, 11.5]) expect(at(output, time)).toBeLessThan(0.01)
      const first = run(notes(6, [2.25]), from(2.2, 3.1), [4])
      expect(peak(first.subarray(4.1 * RATE))).toBeLessThan(0.001)
    })

    it('stops by itself after some times around, until it is asked again', () => {
      const all = [2.25, 2.7, 3.05, 3.4, 4.55, 6.85, 7.4]
      const output = run(notes(12, all), (t) => ({ ...from(2.2, 6.1, 6.2)(t), looprounds: 1 }))
      // from 2.2 to 3.2, and from 6.2 to 7.2
      for (const time of [0.05, 0.25, 0.7, 0.85]) expect(at(output, 9 + time), `${time}`).toBeCloseTo(1, 1)
      for (const time of [0.4, 0.55]) expect(at(output, 9 + time), `${time}`).toBeLessThan(0.01)
      expect(peak(output.subarray(4.41 * RATE, 4.54 * RATE))).toBeLessThan(0.01)
      expect(answers).toEqual([{ over: true }, { over: true }])
      expect(layers.map((x) => x && x.number)).toEqual([null, 1, null, 2, null])
      const twice = run(notes(9, [2.25, 3.6, 4.4]), (t) => ({ ...from(2.2)(t), looprounds: 2 }))
      for (const time of [0.25, 0.6]) expect(at(twice, 7 + time)).toBeCloseTo(1, 1)
      expect(at(twice, 7.4)).toBeLessThan(0.01)
    })

    it('stops by itself when it always records, also on the beat, and goes on after a clear', () => {
      const beat = [0, 1, 2, 3, 4, 5, 6]
      const once = run(notes(8, beat), { looper: 1, looprounds: 1 })
      expect(at(once, 7)).toBeCloseTo(1, 1)
      expect(peak(once.subarray(7 * RATE, 7.02 * RATE))).toBeLessThan(0.21) // nothing of the second one
      const output = run(notes(8, [0.2, 3.3]), (t) => ({ looper: 1, looprounds: 1, loopclear: t > 3 ? 1 : 0 }))
      expect(at(output, 6.3)).toBeCloseTo(1, 1)
      expect(at(output, 6.2)).toBeLessThan(0.01)
    })

    it('counts the layers: each time around with something new, and each time that it goes on', () => {
      const told = () => layers.map((x) => x && [x.number, +x.start.toFixed(1), x.seconds])
      run(notes(9, [0.6, 1.7, 5.3, 7.7]), from(0.5, 3.8, 5.2, 5.6, 7.6))
      // nothing was added from 2.5 on
      const first = [null, [1, 0.5, 1], [2, 1.5, 1], [3, 2.5, 1], [3, 3.5, 1], null]
      expect(told()).toEqual([...first, [3, 5.2, 1], null, [4, 7.6, 1], [5, 8.6, 1]])
      // it comes in a moment after its first note
      run(notes(3, [0.6]), (t) => ({ looper: t < 0.603 ? 0 : 1 }))
      expect(told().slice(0, 2)).toEqual([null, [1, 0.6, 1]])
      // it is as many as are left after an undo, and after that of a clear
      run(notes(9, [0.6, 1.7, 5.3, 6.3]), from(0.5, 2.3, 5.2, 6.6, 7.6), [7])
      expect(told().at(-2)).toEqual([3, 7.6, 1])
      const clear = (t: number) => ({ ...from(0.5)(t), loopclear: t > 3.1 && t < 3.2 ? 1 : 0 })
      run(notes(6, [0.6, 1.7]), clear)
      expect(told().at(-1)![0]).toBe(1)
      run(notes(6, [0.6, 1.7]), clear, [3.4])
      expect(told().at(-1)![0]).toBe(3)
    })

    it('goes by when it was sung', () => {
      // comes in 0.08 later: one before it was on, one at the start, one at the end, and one after that
      const heard = [2.1, 2.25, 2.85, 3.05].map((time) => time + 0.08)
      const output = run(notes(8, heard), (t) => ({ ...from(2.24, 2.96)(t), latency: 0.08 }))
      for (const n of [4, 6]) {
        for (const time of [0.25, 0.85]) expect(at(output, n + time)).toBeCloseTo(1, 1)
        for (const time of [0.1, 0.05]) expect(at(output, n + time)).toBeLessThan(0.01)
      }
    })

    it('plays a reel without recording, where it belongs', () => {
      const samples = [0, 1].map(() => notes(1, [0.25]).slice(0, RATE))
      const messages: Message[] = [
        [0.4, { reel: 'a', at: 0.63 }],
        [0.5, { load: 'a', at: 0.63, samples }],
      ]
      for (const looper of [(t: number) => (t < 0.63 ? 0 : 1), () => 1]) {
        const output = run(notes(6, [2.6]), (t) => ({ looper: looper(t), looprecord: 0 }), messages)
        for (const time of [1.25, 3.25, 5.25]) expect(at(output, time)).toBeCloseTo(1, 1)
        for (const time of [1.6, 3.6, 5.4]) expect(at(output, time)).toBeLessThan(0.01)
      }
      const tone = [0, 1].map(() => sound(1, (t) => 0.2 * Math.cos(2 * Math.PI * 100 * t)).slice(0, RATE))
      const late: Message[] = [
        [0, { reel: 'a', at: 0 }],
        [0.32, { load: 'a', at: 0, samples: tone }],
      ]
      const smooth = run(notes(3, []), { looper: 1, looprecord: 0 }, late)
      expect(peak(smooth.map((x, i) => (i ? x - smooth[i - 1] : 0)))).toBeLessThan(0.01)
      const added = run(notes(7, [2.6]), from(2.5, 2.9), messages)
      for (const time of [3.25, 3.6, 6.25, 6.6]) expect(at(added, time)).toBeCloseTo(1, 1)
    })
  })

  describe('clear', () => {
    const between = (from: number, to: number) => (t: number) => ({
      looper: 1,
      loopclear: t >= from && t < to ? 1 : 0,
    })

    it('empties the loop at once, which then builds up again', () => {
      const output = run(notes(6, [0.25, 0.6, 2.75]), between(2.3, 2.4))
      expect(at(output, 2.25 - 1)).toBeCloseTo(1, 1)
      for (const time of [2.6, 3.25, 3.6, 5.25]) expect(at(output, time)).toBeLessThan(0.001)
      for (const time of [3.75, 4.75]) expect(at(output, time)).toBeCloseTo(1, 1)
    })

    it('does it once, however long it is at 1, and keeps what is played from then on', () => {
      const output = run(notes(8, [0.25, 2.01, 5.4]), between(2, 5))
      expect(at(output, 2.25)).toBeLessThan(0.001)
      for (const time of [3.01, 4.01, 6.01, 6.4]) expect(at(output, time)).toBeCloseTo(1, 1)
    })

    it('does not click', () => {
      const tone = sound(4, (t) => (t < 1 ? 0.2 * Math.cos(2 * Math.PI * 100 * t) : 0))
      const output = run(tone, between(2.501, 2.7)).subarray(1.5 * RATE)
      expect(peak(output.map((x, i) => (i ? x - output[i - 1] : 0)))).toBeLessThan(0.01)
      expect(peak(output.subarray(1.1 * RATE))).toBeLessThan(1e-9)
    })

    it('can be undone, with what came after it, until that has gone around', () => {
      for (const undo of [2.45, 2.95, 3.2]) {
        const output = run(notes(6, [0.25, 0.6, 2.75]), between(2.4, 2.5), [undo])
        expect(answers).toEqual([{ undone: true }])
        for (const time of [4.25, 4.6]) expect(at(output, time)).toBeCloseTo(1, 1)
        if (undo > 2.9) expect(at(output, 4.75)).toBeLessThan(0.001)
      }
      // later than that, only the new layer goes
      const output = run(notes(8, [0.25, 4.75]), between(2.4, 2.5), [4.95])
      expect(peak(output.subarray(5 * RATE))).toBeLessThan(0.001)
      // and it goes on, also when it is still at 1
      const held = run(notes(6, [0.25]), between(2.4, 5), [3])
      for (const time of [3.25, 4.25, 5.25]) expect(at(held, time)).toBeCloseTo(1, 1)
    })

    it('records something new when it is frozen', () => {
      const output = run(notes(8, [0.25, 3.6, 6.1]), (t) => ({ ...between(3.3, 3.4)(t), grainfreeze: t > 1.5 ? 1 : 0 }))
      expect(at(output, 2.25)).toBeCloseTo(1, 1)
      for (const time of [5.6, 6.6, 7.6]) expect(at(output, time)).toBeCloseTo(1, 1)
      for (const time of [4.25, 7.1, 7.25]) expect(at(output, time)).toBeLessThan(0.01)
      // undone, it is what it was
      const undone = run(notes(8, [0.25]), (t) => ({ ...between(3.3, 3.4)(t), grainfreeze: t > 1.5 ? 1 : 0 }), [3.7])
      for (const time of [4.25, 5.25, 7.25]) expect(at(undone, time)).toBeCloseTo(1, 1)
    })
  })

  describe('undo', () => {
    it('takes out the last layer, however long ago it was added', () => {
      for (const time of [2.4, 3.1, 3.24, 5.6]) {
        const output = run(notes(10, [0, 0.6, 2.25]), { looper: 1 }, [time])
        expect(answers).toEqual([{ undone: true }])
        for (const n of [6, 7, 8]) {
          expect(at(output, n)).toBeCloseTo(1, 1)
          expect(at(output, n + 0.6)).toBeCloseTo(1, 1)
          expect(at(output, n + 0.25)).toBeLessThan(0.001)
        }
      }
    })

    it('takes out a layer that crosses the end of the loop, but not those before it', () => {
      const output = run(notes(9, [0.3, 1.5, 3.8, 4.1]), { looper: 1 }, [5.45])
      for (const n of [6, 7]) {
        for (const time of [0.3, 0.5]) expect(at(output, n + time)).toBeCloseTo(1, 1)
        for (const time of [0.1, 0.8]) expect(at(output, n + time)).toBeLessThan(0.001)
      }
    })

    it('empties the loop when it was the first', () => {
      const output = run(notes(6, [0.2]), { looper: 1 }, [2.7])
      expect(peak(output.subarray(2.8 * RATE))).toBeLessThan(0.001)
    })

    it('does it once, until there is something new, and only when the tape still has it', () => {
      run(notes(8, [0, 1.3, 5.2]), { looper: 1 }, [3, 3.5, 6])
      expect(answers).toEqual([{ undone: true }, { undone: false }, { undone: true }])
      run(notes(4, [0]), { looper: 0 }, [1])
      expect(answers).toEqual([{ undone: false }])
      run(notes(4, [0]), { looper: 1, looptime: 32 }, [1])
      expect(answers).toEqual([{ undone: false }])
    })

    it('takes out all that was added since it was frozen', () => {
      const frozenUntil = (from: number, to: number) => (t: number) => ({
        looper: 1,
        grainfreeze: t > 1.5 && (t < from || t > to) ? 1 : 0,
      })
      // for less than the loop, and for almost three times around
      for (const [to, more] of [
        [3.9, []],
        [6.2, [4.7, 5.8]],
      ] as [number, number[]][])
        for (const time of [to - 0.05, to + 0.5, 20.1]) {
          const output = run(notes(23, [0.25, 3.6, ...more]), frozenUntil(3.5, to), [time])
          expect(answers).toEqual([{ undone: true }])
          expect(at(output, 22.25)).toBeCloseTo(1, 1)
          expect(peak(output.subarray(21.36 * RATE, 22.24 * RATE))).toBeLessThan(0.002) // the end of the first note
        }
      // nothing was added since then, so it is the layer before that
      const before = run(notes(9, [0.25, 1.4]), frozenUntil(3.5, 3.9), [4.5])
      expect(at(before, 7.25)).toBeCloseTo(1, 1)
      expect(at(before, 7.4)).toBeLessThan(0.01)
      // too long ago for the tape
      const long = run(notes(56, [0.25, 3.6, 49.7]), frozenUntil(3.5, 51), [52.1])
      for (const time of [54.25, 54.6]) expect(at(long, time)).toBeCloseTo(1, 1)
      expect(at(long, 54.7)).toBeLessThan(0.01) // the end of the note before it
    })

    it('works on a frozen loop, and with an older layer that fades', () => {
      const frozen = run(notes(9, [0, 1.3]), (t) => ({ looper: 1, grainfreeze: t > 2.6 && t < 6.7 ? 1 : 0 }), [4.4])
      for (const n of [5, 6, 7, 8]) {
        expect(at(frozen, n)).toBeCloseTo(1, 1)
        expect(at(frozen, n - 0.7 + 1)).toBeLessThan(0.001)
      }
      const fading = run(notes(5, [0, 1.3]), { looper: 0.8 }, [2.5])
      expect(at(fading, 3)).toBeGreaterThan(0.5)
      expect(at(fading, 3.3)).toBeLessThan(0.001)
    })

    it('leaves the loop as if the layer was never there, at any moment', () => {
      const tone = (from: number, to: number, hz: number) => (t: number) =>
        t > from && t < to ? 0.2 * Math.sin(2 * Math.PI * hz * t) * Math.min(1, (t - from) * 50, (to - t) * 50) : 0
      const [first, layer] = [tone(0.1, 0.9, 200), tone(1.7, 2.4, 330)]
      const frozen = (t: number): Settings => ({ looper: 1, grainfreeze: t > 2.65 && t < 5.2 ? 1 : 0 })
      for (const settings of [{ looper: 1 }, frozen]) {
        const without = run(sound(8, first), settings)
        for (const time of [2.41, 2.7, 2.99, 3, 3.41, 3.695, 4.1, 4.38, 4.65, 5.7]) {
          const output = run(
            sound(8, (t) => first(t) + layer(t)),
            settings,
            [time],
          )
          const from = Math.ceil((time + 0.02) * RATE)
          expect(peak(output.map((x, i) => (i < from ? 0 : x - without[i]))), `at ${time}`).toBeLessThan(0.002)
        }
      }
    })

    it('does not click', () => {
      const input = sound(8, (t) =>
        t < 1
          ? 0.2 * Math.sin(2 * Math.PI * 100 * t)
          : t > 2.0525 && t < 3.6
            ? 0.2 * Math.sin(2 * Math.PI * 130 * (t - 2.0525)) * Math.min(1, (3.6 - t) * 20)
            : 0,
      )
      const output = run(input, { looper: 1 }, [4.333])
      const steps = output.subarray(4.2 * RATE).map((x, i, all) => (i ? x - all[i - 1] : 0))
      expect(peak(steps)).toBeLessThan(0.02)
    })
  })

  describe('a reel', () => {
    const named = (reel: string | null, time: number): Message => [Math.max(0, time - 0.1), { reel, at: time }]
    const loaded = (load: string, time: number, samples: Float32Array[] | null, late = 0): Message => [
      Math.max(0, time - 0.05) + late,
      { load, at: time, samples },
    ]
    const saved = () => answers.filter((x): x is { reel: string; samples: Float32Array[] } => 'reel' in x)
    // a loop of a second with a note at 0.25
    const stored = [0, 1].map(() => notes(1, [0.25]).slice(0, RATE))
    const stopAt = (time: number) => (t: number) => ({ looper: t < time ? 1 : 0, playing: t < time ? 1 : 0 })

    it('is saved when it stops, as it was, and goes on with what was saved', () => {
      run(notes(4, [0.1, 1.6]), stopAt(3.35), [named('a', 0), loaded('a', 0, null)])
      expect(saved().map(({ reel }) => reel)).toEqual(['a'])
      const [{ samples }] = saved()
      expect(samples[0]).toHaveLength(RATE)
      expect(at(samples[0], 0.1)).toBeCloseTo(1, 1)
      expect(at(samples[0], 0.6)).toBeCloseTo(1, 1)
      expect(at(samples[0], 0.4)).toBeLessThan(0.001)
      // it starts somewhere else in the loop, and still is where it was
      const output = run(notes(6, [2.8]), (t) => ({ looper: t < 0.5 ? 0 : 1 }), [
        named('a', 0.5),
        loaded('a', 0.5, samples),
      ])
      expect(peak(output.subarray(0, 0.5 * RATE))).toBe(0)
      expect(at(output, 0.6)).toBeCloseTo(1, 1)
      for (const time of [4.1, 4.6, 4.8]) expect(at(output, time)).toBeCloseTo(1, 1)
      expect(at(output, 4.35)).toBeLessThan(0.001)
    })

    it('adds what played before it was there, and comes in without a click', () => {
      const output = run(notes(4, [0.1]), { looper: 1 }, [named('a', 0), loaded('a', 0, stored, 0.32)])
      for (const n of [1, 2, 3]) for (const time of [0.1, 0.25]) expect(at(output, n + time)).toBeCloseTo(1, 1)
      const tone = [0, 1].map(() => sound(1, (t) => 0.2 * Math.cos(2 * Math.PI * 100 * t)).slice(0, RATE))
      const late = run(
        sound(3, () => 0),
        { looper: 1 },
        [named('a', 0), loaded('a', 0, tone, 0.32)],
      )
      expect(peak(late.map((x, i) => (i ? x - late[i - 1] : 0)))).toBeLessThan(0.01)
      expect(rms(late.subarray(2 * RATE))).toBeCloseTo(0.2 * Math.SQRT1_2, 2)
    })

    it('comes with the first note, which also sets how long the loop is', () => {
      const from = 0.501 // within a block
      const output = run(
        sound(4, () => 0),
        (t) => (t < from ? { looper: 0, looptime: 4, cycle: 2 } : { looper: 1 }),
        [named('a', from), loaded('a', from, stored)],
      )
      expect(peak(output.subarray(0, 0.5 * RATE))).toBe(0)
      for (const n of [1, 2, 3]) expect(at(output, n + 0.25)).toBeCloseTo(1, 1)
    })

    it('fills the loop at another tempo', () => {
      const output = run(
        sound(5, () => 0),
        { looper: 1, cycle: 1.5 },
        [named('a', 0), loaded('a', 0, stored)],
      )
      expect(at(output, 1.5 + 0.375)).toBeCloseTo(1, 1)
      expect(at(output, 1.5 + 0.55)).toBeLessThan(0.01)
    })

    it('can be undone back to what was saved, and frozen', () => {
      const output = run(notes(6, [0.6]), { looper: 1 }, [named('a', 0), loaded('a', 0, stored), 0.9])
      expect(answers).toContainEqual({ undone: true })
      expect(at(output, 2.25)).toBeCloseTo(1, 1)
      expect(at(output, 2.6)).toBeLessThan(0.001)
      const frozen = run(notes(4, [0.6]), { looper: 1, grainfreeze: 1 }, [named('a', 0), loaded('a', 0, stored)])
      expect(at(frozen, 2.25)).toBeCloseTo(1, 1)
      expect(at(frozen, 2.6)).toBeLessThan(0.01)
    })

    it('keeps what plays when it gets a name, and starts empty for another one', () => {
      const output = run(notes(6, [0.1]), stopAt(5.2), [
        named('a', 1.5),
        loaded('a', 1.5, null),
        named('b', 3.5),
        loaded('b', 3.5, null),
      ])
      expect(at(output, 3.1)).toBeCloseTo(1, 1)
      expect(peak(output.subarray(3.6 * RATE))).toBeLessThan(0.001)
      expect(saved().map(({ reel, samples }) => [reel, Math.round(at(samples[0], 0.1))])).toEqual([
        ['a', 1],
        ['b', 0],
      ])
    })

    it('plays what replaces it, or nothing once it is deleted, and saves neither', () => {
      const start = [named('a', 0), loaded('a', 0, stored)]
      const other = [0, 1].map(() => notes(1, [0.75]).slice(0, RATE))
      // something was added, and is being saved
      const replaced = (samples: Float32Array[] | null) =>
        run(notes(6, [1.6]), { looper: 1 }, [
          ...start,
          [2.45, { save: true }],
          loaded('a', 2.5, samples, 0.2), // late, when the page is busy
        ])
      const output = replaced(other)
      expect(at(output, 2.25)).toBeCloseTo(1, 1)
      for (const time of [3.75, 5.75]) expect(at(output, time)).toBeCloseTo(1, 1)
      for (const time of [3.25, 3.6, 5.25]) expect(at(output, time)).toBeLessThan(0.01)
      expect(saved().length).toBe(1) // before
      expect(peak(replaced(null).subarray(2.7 * RATE))).toBeLessThan(0.001)
      expect(saved().length).toBe(1)
    })

    it('records again with looprounds once it is deleted, as after a clear', () => {
      const output = run(notes(7, [0.2, 3.3]), { looper: 1, looprounds: 1 }, [
        named('a', 0),
        loaded('a', 0, null),
        loaded('a', 3, null),
      ])
      expect(at(output, 2.2)).toBeCloseTo(1, 1)
      expect(at(output, 6.3)).toBeCloseTo(1, 1)
      expect(at(output, 6.2)).toBeLessThan(0.01)
    })

    it('is not saved before it was loaded, or erased by a note without it', () => {
      run(notes(3, [0.1]), stopAt(2), [named('a', 0)])
      expect(saved()).toEqual([])
      // the note at 2 doesn't have the effect, and the page is hidden after that
      const settings = (t: number) => ({ looper: t < 2 ? 1 : 0 })
      const messages: Message[] = [named('a', 0), loaded('a', 0, stored), named(null, 2), [4, { save: true }]]
      run(notes(5, [0.6, 3]), settings, messages)
      for (const { samples } of saved()) expect(at(samples[0], 0.25)).toBeCloseTo(1, 1)
      expect(saved().length).toBeGreaterThan(0)
    })

    it('is saved when recording ends, and after an undo and a clear', () => {
      const until = (time: number) => (t: number) => ({ looper: 1, looprecord: t < time ? 1 : 0 })
      const start = [named('a', 0), loaded('a', 0, null)]
      const levels = () => saved().map(({ samples }) => [0.1, 0.6].map((time) => Math.round(at(samples[0], time))))
      run(notes(4, [0.1, 1.6]), until(1.9), start)
      expect(levels()).toEqual([[1, 1]])
      run(notes(4, [0.1, 1.6]), until(1.9), [...start, 2.5])
      expect(levels()).toEqual([
        [1, 1],
        [1, 0], // it was always on, so that is the last time around
      ])
      run(notes(4, [0.1, 1.6]), { looper: 1 }, [...start, 2.2])
      expect(levels()).toEqual([[1, 0]])
      run(notes(4, [0.1]), (t) => ({ looper: 1, loopclear: t > 1.5 ? 1 : 0 }), start)
      expect(levels()).toEqual([[0, 0]])
      // nothing has changed
      run(notes(4, []), (t) => ({ looper: 1, looprecord: t < 1 || t > 2 ? 1 : 0 }), [
        named('a', 0),
        loaded('a', 0, stored),
      ])
      expect(saved()).toEqual([])
    })

    it('tells where in the loop it is', () => {
      const asked = [2.3, 2.1, 1.95].map((mark): Message => [2.35, { mark }])
      run(notes(3, [0.1]), { looper: 1, origin: 0.2 }, asked)
      const places = answers.map((x) => (x as { marked: number }).marked)
      expect(places.map((x) => +x.toFixed(3))).toEqual([0.1, 0.9, 0.75])
      run(notes(3, [0.1]), { looper: 0 }, asked.slice(0, 1))
      expect(answers).toEqual([{ marked: null }])
    })

    it('is saved now and then, and at once when asked', () => {
      run(notes(33, [0.1, 20.6]), { looper: 1 }, [named('a', 0), loaded('a', 0, null)])
      expect(saved()).toHaveLength(1)
      run(notes(2, [0.1]), { looper: 1 }, [
        named('a', 0),
        loaded('a', 0, null),
        [1.5, { save: true }],
        [1.6, { save: true }],
      ])
      expect(saved()).toHaveLength(1)
      expect(at(saved()[0].samples[0], 0.1)).toBeCloseTo(1, 1)
    })
  })

  const GRAINS = { looper: 1, grains: 1, graindensity: 8, grainsize: 1 / 8, grainshape: 0 }
  it('lets grains play from anywhere in a long loop', () => {
    const settings = { ...GRAINS, looptime: 16, cycle: 2, graindelay: 12 }
    const output = run(notes(26, [1]), settings)
    expect(peak(output.subarray(2 * RATE, 24.9 * RATE))).toBeLessThan(0.01)
    expect(peak(output.subarray(25 * RATE, 25.1 * RATE))).toBeGreaterThan(0.1)
  })

  // how much there is of a frequency
  const level = (x: Float32Array, hz: number) => {
    let [re, im] = [0, 0]
    x.forEach((v, i) => {
      re += v * Math.cos((2 * Math.PI * hz * i) / RATE)
      im += v * Math.sin((2 * Math.PI * hz * i) / RATE)
    })
    return (2 * Math.hypot(re, im)) / x.length
  }
  describe('with a place in it', () => {
    // each quarter of the loop has a pitch of its own
    const HZ = [300, 500, 700, 1100]
    const input = sound(12, (t) => (t < 2 ? 0.2 * Math.sin(2 * Math.PI * HZ[Math.floor(t * 2)] * t) : 0))
    const loop = { ...GRAINS, looptime: 2, graindensity: 4, grainsize: 1 / 4 }
    const heard = (x: Float32Array, from: number) => {
      const levels = HZ.map((hz) => level(x.subarray((from + 0.03) * RATE, (from + 0.2) * RATE), hz))
      return HZ[levels.indexOf(Math.max(...levels))]
    }
    const everywhere = [4, 4.25, 5.5, 6.75, 7, 9.25]
    it('stays there while the loop goes around', () => {
      HZ.forEach((hz, i) => {
        const output = run(input, { ...loop, grainseek: i / 4 })
        expect(everywhere.map((time) => heard(output, time))).toEqual(everywhere.map(() => hz))
      })
    })

    it('stays there while it is frozen, after that, and backwards', () => {
      const frozen = run(input, (t) => ({ ...loop, grainseek: 0.5, grainfreeze: t > 4.3 && t < 7.1 ? 1 : 0 }))
      expect(everywhere.map((time) => heard(frozen, time))).toEqual(everywhere.map(() => 700))
      const backwards = run(input, { ...loop, grainseek: 0.5, grainsize: -1 / 4 })
      expect(everywhere.map((time) => heard(backwards, time))).toEqual(everywhere.map(() => 500))
    })

    it('counts from the beat, and works with an octave', () => {
      const output = run(input, { ...loop, grainseek: 0.25, origin: 0.5, grainpitch: 12, grainsize: 1 / 8 })
      const x = output.subarray(6.01 * RATE, 6.11 * RATE)
      expect(level(x, 1400)).toBeGreaterThan(5 * level(x, 1000))
    })
  })

  it('records the grains, so that they climb each time around', () => {
    const input = sound(4, (t) => (t < 1 ? 0.2 * Math.sin(2 * Math.PI * 200 * t) : 0))
    const climb = { ...GRAINS, looper: 0.5, grainpitch: 12, graindelay: 1, grainfeedback: 0.6 }
    const output = run(input, climb)
    const part = (n: number) => output.subarray((n + 0.3) * RATE, (n + 0.7) * RATE)
    expect(level(part(1), 400)).toBeGreaterThan(5 * level(part(1), 800))
    expect(level(part(2), 800)).toBeGreaterThan(
      5 * level(run(input, { ...climb, grainfeedback: 0 }).subarray(2.3 * RATE, 2.7 * RATE), 800),
    )
  })

  it('stays within full scale with all of it at 1', () => {
    const input = sound(12, (t) => 0.8 * Math.sin(2 * Math.PI * 100 * t))
    for (const grains of [0, 0.5, 1])
      expect(peak(run(input, { ...GRAINS, grains, grainfeedback: 1, graindelay: 1 }))).toBeLessThan(1.2)
  })

  it('gets duller each time around with wear', () => {
    const input = sound(6, (t) => (t < 0.5 ? 0.2 * Math.sin(2 * Math.PI * 5000 * t) : 0))
    const loud = (loopwear: number) => rms(run(input, { looper: 1, loopwear }).subarray(5.1 * RATE, 5.4 * RATE))
    expect(loud(0.5)).toBeLessThan(0.3 * loud(0))
    expect(loud(0)).toBeCloseTo(0.2 * Math.SQRT1_2, 1)
  })

  it('has silent grains on a muted track, and none of the old sound after a stop', () => {
    const muted = run(notes(5, [0]), (t) => ({ ...GRAINS, open: t > 1.5 ? 0 : 1 }))
    expect(peak(muted.subarray(1.6 * RATE))).toBe(0)
    const stopped = run(notes(5, [0.5]), (t) => {
      const isStopped = t > 1 && t < 2.2
      return { ...GRAINS, graindelay: 2, looptime: 2, looper: isStopped ? 0 : 1, playing: isStopped ? 0 : 1 }
    })
    expect(peak(stopped.subarray(1.1 * RATE))).toBeLessThan(0.001)
  })
})
