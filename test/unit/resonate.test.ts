import { describe, expect, it } from 'vitest'
import { createResonate, EACH, NOTES, RESONATE_CONTROLS, resonateDefault } from '../../src/effects/resonate'
import type { ResonateParams } from '../../src/effects/resonate'
import * as parts from '../../src/synths/resonator'
import { RATE } from './voice'

const BLOCK = 128
const [MODAL, STRING, SYMPATHETIC] = [0, 1, 2]
type Settings = Partial<ResonateParams> & { notes?: number[] }
const DEFAULTS = {
  ...Object.fromEntries(RESONATE_CONTROLS.map((name) => [name, resonateDefault(name)])),
  resonate: 1,
  resonatestructure: 0.27, // its partials are those of a string
  model: MODAL,
}
const run = (input: Float32Array, settings: Settings | ((time: number) => Settings)) => {
  const play = createResonate(RATE, parts, EACH)
  const output = [0, 1].map(() => new Float32Array(input.length))
  for (let i = 0; i < input.length; i += BLOCK) {
    const { notes = [69], ...now } = typeof settings === 'function' ? settings(i / RATE) : settings
    const part = (x: Float32Array) => x.subarray(i, i + BLOCK)
    const each = Object.fromEntries(NOTES.map((name, n) => [name, notes[n] ?? -1]))
    play([part(input)], output.map(part), { ...DEFAULTS, ...each, ...now } as ResonateParams)
  }
  return output[0]
}
// short bursts of noise, at these times
const hits = (seconds: number, times: number[], level = 0.5) => {
  const output = new Float32Array(Math.floor((seconds * RATE) / BLOCK) * BLOCK)
  let seed = 1
  for (const time of times)
    for (let i = 0; i < 0.005 * RATE; i++) {
      seed = (seed * 16807) % 2147483647
      output[Math.round(time * RATE) + i] = level * (seed / 1073741823 - 1)
    }
  return output
}
// how strong a frequency is from one time to another
const at = (x: Float32Array, note: number, from: number, to: number) => {
  const hz = 440 * 2 ** ((note - 69) / 12)
  const part = x.subarray(from * RATE, to * RATE)
  let [re, im] = [0, 0]
  part.forEach((v, i) => {
    const w = 1 - Math.cos((2 * Math.PI * i) / part.length)
    re += w * v * Math.cos((2 * Math.PI * hz * i) / RATE)
    im += w * v * Math.sin((2 * Math.PI * hz * i) / RATE)
  })
  return (2 * Math.hypot(re, im)) / part.length
}
const peak = (x: Float32Array) => x.reduce((max, v) => Math.max(max, Math.abs(v)), 0)
const between = (x: Float32Array, from: number, to: number) => x.subarray(from * RATE, to * RATE)

describe('resonate', () => {
  it('passes the sound as it is at 0', () => {
    const input = hits(0.5, [0.1])
    expect(run(input, { resonate: 0 })).toEqual(input)
  })

  it.each([
    ['modal', MODAL],
    ['string', STRING],
    ['sympathetic', SYMPATHETIC],
  ])('rings at its notes when it is struck, and not before: %s', (_, model) => {
    const settings = { model, resonatestructure: model === MODAL ? 0.27 : -1, resonatedamping: 0.7 }
    const output = run(hits(1.5, [0.2]), { ...settings, notes: [57, 61] })
    expect(peak(between(output, 0, 0.2))).toBe(0)
    for (const note of [57, 61]) expect(at(output, note, 0.3, 1.3)).toBeGreaterThan(8 * at(output, 59, 0.3, 1.3))
  })

  it('rings for longer with a higher damping, and ends', () => {
    const left = (resonatedamping: number) => peak(between(run(hits(3, [0.1]), { resonatedamping }), 1, 1.2))
    expect(left(0.8)).toBeGreaterThan(20 * left(0.2))
    expect(peak(between(run(hits(3, [0.1]), { resonatedamping: 0.1 }), 2.5, 3))).toBe(0)
  })

  it('lets the note before ring out when another one is struck, and bends to one that is near', () => {
    const settings = (next: number) => (t: number) => ({ resonatedamping: 0.8, notes: [t < 0.95 ? 57 : next] })
    const other = run(hits(2, [0.1, 1]), settings(64))
    for (const note of [57, 64]) expect(at(other, note, 1.1, 2)).toBeGreaterThan(10 * at(other, 60, 1.1, 2))
    const near = run(hits(2, [0.1, 1]), settings(57.5))
    expect(at(near, 57.5, 1.1, 2)).toBeGreaterThan(5 * at(near, 57, 1.1, 2))
  })

  it('rings out, with its settings, when a note comes without it', () => {
    const output = run(hits(2, [0.1, 1]), (t) => (t < 0.5 ? { resonatedamping: 0.8 } : { resonate: 0, notes: [48] }))
    expect(at(output, 69, 1.1, 2)).toBeGreaterThan(0.01)
    expect(at(output, 48, 1.1, 2)).toBeLessThan(0.001)
  })

  it('bends a slack string with loud hits', () => {
    const start = (level: number) => {
      const slack = { model: STRING, resonatestructure: 0, resonatedamping: 0.7, notes: [57] }
      const output = run(hits(0.6, [0.1], level), slack)
      return at(output, 59, 0.11, 0.2) / at(output, 57, 0.11, 0.2)
    }
    expect(start(0.9)).toBeGreaterThan(1.3 * start(0.05))
  })

  it('stays in bounds, whatever goes in and however often its notes change', () => {
    const loud = Float32Array.from({ length: 2 * RATE - ((2 * RATE) % BLOCK) }, (_, i) =>
      Math.sin((2 * Math.PI * 440 * i) / RATE),
    )
    for (const model of [MODAL, STRING, SYMPATHETIC]) {
      const output = run(loud, (t) => ({
        model,
        resonatedamping: 1,
        resonatestructure: -1,
        notes: [69, 45 + 2 * Math.floor(t * 20)],
      }))
      expect(output.every((x) => Math.abs(x) <= 1)).toBe(true)
    }
  })
})
