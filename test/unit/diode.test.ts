import { describe, expect, it } from 'vitest'
import { createDiode, DIODE_CONTROLS, diodeDefault, type DiodeParams } from '../../src/effects/diode'
import { RATE } from './voice'

const BLOCK = 128
const DEFAULTS = Object.fromEntries(DIODE_CONTROLS.map((name) => [name, diodeDefault(name)])) as unknown as DiodeParams
type Settings = Partial<DiodeParams>
const sound = (seconds: number, fn: (time: number) => number) =>
  Float32Array.from({ length: Math.floor((seconds * RATE) / BLOCK) * BLOCK }, (_, i) => fn(i / RATE))
// it fades in on a silence first
const run = (inputs: Float32Array[], settings: Settings) => {
  const play = createDiode(RATE)
  const length = inputs[0].length
  const output = [0, 1].map(() => new Float32Array(length))
  const quiet = new Float32Array(BLOCK)
  const values = { ...DEFAULTS, diode: 1, ...settings }
  for (let i = 0; i < 0.1 * RATE; i += BLOCK) play([quiet], [new Float32Array(BLOCK), new Float32Array(BLOCK)], values)
  for (let i = 0; i < length; i += BLOCK) {
    const part = (x: Float32Array) => x.subarray(i, i + BLOCK)
    play(inputs.map(part), output.map(part), values)
  }
  return output
}
const sine = (hz: number, level = 0.1) => sound(0.5, (t) => level * Math.sin(2 * Math.PI * hz * t))
const ping = (seconds: number) => sound(seconds, (t) => (t < 0.01 ? 0.3 : 0))
const peak = (x: Float32Array, from = 0, to = x.length / RATE) =>
  x.subarray(from * RATE, to * RATE).reduce((max, v) => Math.max(max, Math.abs(v)), 0)
const pitch = (x: Float32Array, from: number, to: number) => {
  const part = x.subarray(from * RATE, to * RATE)
  const zeros = [...part].flatMap((v, i) => (i && part[i - 1] < 0 && v >= 0 ? [i - v / (v - part[i - 1])] : []))
  return (RATE * (zeros.length - 1)) / (zeros.at(-1)! - zeros[0])
}

describe('diode', () => {
  it('passes the sound as it is at 0', () => {
    const input = sine(300)
    expect(run([input], { diode: 0 })).toEqual([input, input])
  })

  it('takes away what is above its frequency, or what is below it', () => {
    const through = (hz: number, settings: Settings) =>
      peak(run([sine(hz)], { diodefreq: 500, diodeq: 0, ...settings })[0], 0.3)
    expect(through(50, {}) / through(5000, {})).toBeGreaterThan(50)
    const high = { diodelp: 0, diodehp: 1 }
    expect(through(5000, high) / through(50, high)).toBeGreaterThan(2.5)
  })

  it('rings at its frequency when it is struck, and longer with more resonance', () => {
    for (const hz of [50, 400]) {
      const [x] = run([ping(1)], { diodefreq: hz, diodeq: 0.84, diodelp: 0.3 })
      expect(Math.abs(12 * Math.log2(pitch(x, 0.3, 0.6) / hz))).toBeLessThan(0.7)
    }
    const left = [0.6, 0.72, 0.84].map((diodeq) =>
      peak(run([ping(0.5)], { diodefreq: 50, diodeq, diodelp: 0.3 })[0], 0.1, 0.13),
    )
    expect(left[1]).toBeGreaterThan(4 * left[0])
    expect(left[2]).toBeGreaterThan(4 * left[1])
    const [x] = run([ping(2)], { diodefreq: 50, diodeq: 0.84, diodelp: 0.3 })
    expect(peak(x, 1.8)).toBeLessThan(0.001)
  })

  it('sings by itself above the mark, and never gets too loud', () => {
    const silence = sound(3, () => 0)
    expect(peak(run([silence], { diodefreq: 200, diodeq: 0.86 })[0])).toBeLessThan(0.001)
    const [x] = run([silence], { diodefreq: 200, diodeq: 0.95 })
    expect(peak(x, 2.5)).toBeGreaterThan(0.6)
    expect(Math.abs(12 * Math.log2(pitch(x, 2.5, 3) / 200))).toBeLessThan(1.8) // lower when it is loud
    for (const diodefreq of [10, 1000, 18000])
      for (const diodesalt of [0, 0.3, 1]) {
        const [loud] = run([sine(110, 1)], { diodefreq, diodesalt, diodeq: 1, diodelp: 3, diodehp: 3 })
        expect(loud.every((v) => Math.abs(v) <= 0.81)).toBe(true) // and so is a number
      }
  })

  it('fades out when the track is muted, however much it sang, and sings again after that', () => {
    const play = createDiode(RATE)
    const seconds = (length: number, settings: Settings) => {
      const output = [0, 1].map(() => new Float32Array(Math.floor((length * RATE) / BLOCK) * BLOCK))
      for (let i = 0; i < output[0].length; i += BLOCK)
        play(
          [new Float32Array(BLOCK)],
          output.map((x) => x.subarray(i, i + BLOCK)),
          { ...DEFAULTS, diode: 1, diodefreq: 50, diodeq: 1, ...settings },
        )
      return output[0]
    }
    expect(peak(seconds(3, {}), 2.5)).toBeGreaterThan(0.5)
    const muted = seconds(1, { open: 0 })
    expect(peak(muted, 0, 0.01)).toBeGreaterThan(0.1)
    expect(peak(muted, 0.3)).toBeLessThan(0.001)
    expect(peak(seconds(3, {}), 2.5)).toBeGreaterThan(0.5)
  })

  it('leaves a loud sound the loudest until it sings', () => {
    // a note, and a partial of it at the frequency of the filter
    const input = sound(1, (t) => 0.25 * Math.sin(2 * Math.PI * 65 * t) + 0.03 * Math.sin(2 * Math.PI * 520 * t))
    const level = (diodeq: number) => Math.hypot(...run([input], { diodefreq: 520, diodeq })[0].subarray(RATE / 2))
    expect(level(0.8) / level(0)).toBeLessThan(1.5)
    expect(level(1) / level(0)).toBeGreaterThan(1.8)
  })

  it('gets rougher with salt', () => {
    // what is not at a multiple of the note
    const rough = (diodesalt: number) => {
      const [x] = run([sine(100, 0.3)], { diodefreq: 300, diodeq: 0.92, diodesalt })
      const period = RATE / 100
      let [off, all] = [0, 0]
      for (let i = 0.3 * RATE; i < 0.45 * RATE; i++) {
        off += (x[i] - x[i - period]) ** 2
        all += x[i] ** 2
      }
      return off / all
    }
    expect(Math.max(rough(0.5), rough(1))).toBeGreaterThan(0.1)
    expect(run([sine(100)], { diodesalt: 0.5 })).not.toEqual(run([sine(100)], { diodesalt: 0 }))
  })

  it('goes around with the sound when there is some salt, without a noise of its own', () => {
    const [x] = run([sine(100, 0.3)], { diodefreq: 500, diodesalt: 0.4 })
    for (let i = 0.3 * RATE; i < 0.45 * RATE; i++) expect(Math.abs(x[i] - x[i - RATE / 100])).toBeLessThan(0.001)
  })

  it('keeps the sides apart once they differ', () => {
    const [left, right] = run([sine(200), sound(0.5, () => 0)], {})
    expect(peak(left, 0.1)).toBeGreaterThan(0.02)
    expect(peak(right, 0.1)).toBeLessThan(0.001)
    const [a, b] = run([sine(200)], {})
    expect(a).toEqual(b)
  })
})
