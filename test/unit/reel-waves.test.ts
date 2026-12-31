import { describe, expect, it } from 'vitest'
import { findNote, spectrum, wavesOf } from '../../src/effects/reel-waves'

const RATE = 48000
const SIZE = 8192
const reelOf = (seconds: number, fn: (time: number) => number) => {
  const data = Float32Array.from({ length: seconds * RATE }, (_, i) => fn(i / RATE))
  return { samples: [data, data], rate: RATE }
}
const tone = (hz: number, levels: number[]) => (t: number) =>
  levels.reduce((sum, level, n) => sum + 0.3 * level * Math.sin(2 * Math.PI * hz * (n + 1) * t + n), 0)
// how strong the first partials of a wave are, next to the strongest
const partials = (wave: Float32Array, count: number) => {
  const levels = Array.from({ length: count }, (_, n) => {
    let [re, im] = [0, 0]
    wave.forEach((x, i) => {
      re += x * Math.cos((2 * Math.PI * (n + 1) * i) / wave.length)
      im += x * Math.sin((2 * Math.PI * (n + 1) * i) / wave.length)
    })
    return Math.hypot(re, im)
  })
  return levels.map((x) => x / Math.max(...levels))
}
const rms = (x: Float32Array) => Math.sqrt(x.reduce((sum, v) => sum + v * v, 0) / x.length)

describe('the waves of a reel', () => {
  it.each([
    ['a sine', [1]],
    ['a sawtooth', [1, 1 / 2, 1 / 3, 1 / 4, 1 / 5, 1 / 6, 1 / 7, 1 / 8]],
    ['a square', [1, 0, 1 / 3, 0, 1 / 5, 0, 1 / 7]],
    ['a voice, with a soft fundamental', [0.3, 0.6, 1, 0.5, 0.2, 0.1]],
  ])('find the note of %s', (_, levels) => {
    for (const hz of [65.4, 110, 220, 523.25]) {
      const levelsAt = spectrum(Float32Array.from({ length: SIZE }, (_, i) => tone(hz, levels)(i / RATE)))
      const found = (findNote(levelsAt, (45 / RATE) * SIZE, (1200 / RATE) * SIZE) * RATE) / SIZE
      expect(Math.abs(12 * Math.log2(found / hz)), `${hz}`).toBeLessThan(1)
    }
  })

  it('have the partials of each moment, whatever its note, and are all as loud', async () => {
    const [dark, bright] = [
      [1, 0.2],
      [0.2, 0.4, 1, 0.4],
    ]
    const reel = reelOf(4, (t) => (t < 2 ? tone(110, dark)(t) : 0.1 * tone(165, bright)(t)))
    const waves = await wavesOf(reel, 0, 4 * RATE)
    expect(waves).toHaveLength(128)
    partials(waves[20], 4).forEach((x, i) => expect(x).toBeCloseTo(dark[i] ?? 0, 1))
    partials(waves[110], 4).forEach((x, i) => expect(x).toBeCloseTo(bright[i], 1))
    for (const wave of waves) expect(rms(wave)).toBeCloseTo(0.4, 2)
  })

  it('stay on the last sound in a silence, and start with the first', async () => {
    const reel = reelOf(3, (t) => (t > 1 && t < 2 ? tone(220, [1, 0.5])(t) : 0))
    const waves = await wavesOf(reel, 0, 3 * RATE)
    for (const i of [0, 64, 127]) expect(partials(waves[i], 2)[1]).toBeCloseTo(0.5, 1)
  })

  it('come from one splice, however short, and are silent for an empty reel', async () => {
    const reel = reelOf(1, (t) => (t < 0.5 ? tone(220, [1])(t) : tone(220, [0.2, 1])(t)))
    const waves = await wavesOf(reel, 0.5 * RATE, 0.6 * RATE)
    expect(partials(waves[0], 2)[0]).toBeLessThan(0.4)
    expect(waves.flatMap((wave) => [...wave]).every(Number.isFinite)).toBe(true)
    const empty = await wavesOf(
      reelOf(1, () => 0),
      0,
      RATE,
    )
    expect(Math.max(...empty.map(rms))).toBe(0)
  })
})
