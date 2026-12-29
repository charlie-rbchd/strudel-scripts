import { describe, expect, it } from 'vitest'
import { createGate, createMemory, openOf, ringOf, SPEED, type Opening } from '../../src/effects/low-pass-gate'

const RATE = 48000
const saw = (n: number) => Float32Array.from({ length: n }, (_, i) => (((i * 110) / RATE) % 1) - 0.5)
const through = (opening: Opening, seconds = 1) => {
  const blocks = Math.ceil((seconds * RATE) / 128)
  const input = saw(blocks * 128)
  const sound = new Float32Array(blocks * 128)
  const run = createGate(RATE, { ...opening, share: 0.5, speed: SPEED })
  for (let i = 0; i < sound.length; i += 128)
    run([input.subarray(i, i + 128)], [sound.subarray(i, i + 128)], undefined, i)
  return sound
}
const level = (sound: Float32Array, at: number) => {
  const part = sound.subarray(at * RATE, (at + 0.02) * RATE)
  return 20 * Math.log10(Math.hypot(...part) / Math.sqrt(part.length) + 1e-12)
}
// how much of it changes from one sample to the next, which high frequencies do most
const brightness = (sound: Float32Array, at: number) => {
  const part = sound.subarray(at * RATE, (at + 0.02) * RATE)
  return Math.hypot(...part.slice(1).map((x, i) => x - part[i])) / Math.hypot(...part)
}
const hit = (lpg = 0.5, velocity = 1) => createMemory()(1, 0, lpg, velocity)

describe('the low-pass gate', () => {
  it('closes the level and the brightness together, first quickly and then slowly', () => {
    const sound = through(hit())
    const levels = [0, 0.1, 0.2, 0.3, 0.4].map((at) => level(sound, at))
    const falls = levels.slice(1).map((x, i) => levels[i] - x)
    expect(Math.min(...falls)).toBeGreaterThan(3)
    expect(falls[0]).toBeGreaterThan(falls[3])
    expect(brightness(sound, 0.3)).toBeLessThan(brightness(sound, 0) / 3)
  })

  it('rings longer the higher it is', () => {
    const left = [0, 0.25, 0.5, 0.75, 1].map((lpg) => level(through(hit(lpg)), 0.1))
    expect(left).toEqual([...left].sort((a, b) => a - b))
    for (const lpg of [0, 0.5, 0.75]) {
      const sound = through(hit(lpg), 2)
      expect(level(sound, 0) - level(sound, ringOf(lpg) * 0.7)).toBeGreaterThan(30)
    }
  })

  it('is darker and shorter for soft notes', () => {
    const [loud, soft] = [1, 0.4].map((velocity) => through(hit(0.5, velocity)))
    expect(brightness(soft, 0)).toBeLessThan(brightness(loud, 0))
    expect(level(soft, 0) - level(soft, 0.2)).toBeGreaterThan(level(loud, 0) - level(loud, 0.2))
  })

  it('opens further when notes come fast, up to a point', () => {
    const hits = (apart: number) => {
      const open = createMemory()
      return Array.from({ length: 12 }, (_, i) => openOf(open(1, i * apart, 0.5, 1)))
    }
    const fast = hits(0.1)
    expect(fast).toEqual([...fast].sort((a, b) => a - b))
    expect(fast[11]).toBeGreaterThan(fast[0] + 0.1)
    expect(fast[11]).toBeLessThanOrEqual(1)
    expect(hits(3)[11]).toBeCloseTo(fast[0], 2)
  })

  it('remembers for each orbit, and takes a chord as one hit', () => {
    const open = createMemory()
    const first = open(1, 0, 0.5, 1)
    expect(open(1, 0, 0.5, 1)).toEqual(first)
    expect(open(2, 0.1, 0.5, 1)).toEqual({ ...first, start: 0.1 })
    expect(open(1, 0.1, 0.5, 1).rest).toBeGreaterThan(0.05)
  })

  it('does not click', () => {
    const input = new Float32Array(128).fill(0.5)
    const open = createMemory()
    open(1, 0, 1, 1)
    const run = createGate(RATE, { ...open(1, 0.5, 1, 1), start: 0, share: 0.5, speed: SPEED })
    const sound: number[] = []
    for (let i = 0; i < 100; i++) {
      const output = new Float32Array(128)
      run([input], [output], undefined, i * 128)
      sound.push(...output)
    }
    expect(Math.max(...sound.slice(1).map((x, i) => Math.abs(x - sound[i])))).toBeLessThan(0.15)
  })
})
