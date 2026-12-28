import { describe, expect, it } from 'vitest'
import { createWear } from '../../src/effects/wear'
import { RATE } from './voice'

const BLOCK = 128
const OFF = { wear: 0, dropout: 0, hiss: 0 }
type Settings = Partial<typeof OFF>
const run = (input: Float32Array, settings: (time: number) => Settings) => {
  const play = createWear(RATE)
  const output = [new Float32Array(input.length), new Float32Array(input.length)]
  for (let i = 0; i + BLOCK <= input.length; i += BLOCK)
    play(
      [input.subarray(i, i + BLOCK)],
      output.map((x) => x.subarray(i, i + BLOCK)),
      { ...OFF, ...settings(i / RATE) },
    )
  return output
}
const sine = (seconds: number, hz: number, level = 0.25) =>
  Float32Array.from(
    { length: Math.floor((seconds * RATE) / BLOCK) * BLOCK },
    (_, i) => level * Math.sin((2 * Math.PI * hz * i) / RATE),
  )
const rms = (x: Float32Array, from = 0, to = x.length / RATE) => {
  const part = x.subarray(Math.round(from * RATE), Math.round(to * RATE))
  return Math.sqrt(part.reduce((sum, v) => sum + v * v, 0) / part.length)
}
// the level of each hundredth of a second, compared with what came in
const levels = (output: Float32Array, input: Float32Array) =>
  Array.from({ length: Math.floor((input.length / RATE) * 100) }, (_, i) => {
    const [from, to] = [i / 100, (i + 1) / 100]
    return rms(output, from, to) / rms(input, from, to)
  })
const steepest = (x: Float32Array) => x.reduce((max, v, i) => (i ? Math.max(max, Math.abs(v - x[i - 1])) : 0), 0)

describe('a worn tape', () => {
  it('passes the sound as it is at 0, also after it was on', () => {
    const input = sine(1, 1000)
    expect(run(input, () => OFF)[0]).toEqual(input)
    const [left, right] = run(input, (t) => (t < 0.3 ? { wear: 1, hiss: 1 } : OFF))
    expect(left.subarray(0.7 * RATE)).toEqual(input.subarray(0.7 * RATE))
    expect(right.subarray(0.7 * RATE)).toEqual(input.subarray(0.7 * RATE))
  })

  it('loses its highs little by little, and keeps the middle', () => {
    const left = (hz: number, wear: number) => rms(run(sine(4, hz), () => ({ wear }))[0]) / rms(sine(4, hz))
    const highs = [0, 0.3, 0.6, 1].map((wear) => left(8000, wear))
    expect(highs).toEqual([...highs].sort((a, b) => b - a))
    expect(highs[1]).toBeGreaterThan(0.3)
    expect(highs[3]).toBeLessThan(0.15)
    expect(left(500, 1)).toBeGreaterThan(0.6)
    expect(left(500, 1)).toBeLessThan(1.2)
  })

  it('evens out what is loud and what is soft', () => {
    const level = (input: Float32Array) => rms(run(input, () => ({ wear: 1 }))[0])
    expect(level(sine(4, 300, 0.8)) / level(sine(4, 300, 0.1))).toBeLessThan(4)
  })

  it('never has a constant offset, or clicks when it is turned', () => {
    const [output] = run(sine(3, 300), (t) => ({ wear: t < 1 ? 0 : t < 2 ? 1 : 0 }))
    expect(Math.abs(output.reduce((sum, x) => sum + x, 0) / output.length)).toBeLessThan(0.001)
    expect(steepest(output)).toBeLessThan(steepest(sine(1, 300)) * 3)
  })
})

describe('dropouts', () => {
  const input = sine(40, 1000)
  const drops = (dropout: number) => {
    const low = levels(run(input, () => ({ dropout }))[0], input).map((level) => level < 0.6)
    const lengths: number[] = []
    low.forEach((is, i) => {
      if (is && !low[i - 1]) lengths.push(0)
      if (is) lengths[lengths.length - 1]++
    })
    return { count: lengths.length, length: lengths.reduce((sum, x) => sum + x, 0) / lengths.length }
  }

  it('go from rare and long to frequent and short', () => {
    const [few, many] = [drops(0.1), drops(1)]
    expect(few.count).toBeGreaterThan(2)
    expect(few.count).toBeLessThan(30)
    expect(many.count).toBeGreaterThan(60)
    expect(few.length).toBeGreaterThan(2 * many.length)
  })

  it('leave the sound as it is between them, and do not click', () => {
    const [output] = run(input, () => ({ dropout: 0.3 }))
    expect(levels(output, input).filter((level) => Math.abs(level - 1) < 0.001).length).toBeGreaterThan(1500)
    expect(steepest(output)).toBeLessThan(steepest(input) * 1.2)
  })
})

describe('hiss', () => {
  it('is different on both sides, and ends after the sound does', () => {
    const input = sine(6, 1000)
    input.fill(0, 2 * RATE)
    const [left, right] = run(input, () => ({ hiss: 1 }))
    expect(rms(left, 2.2, 2.8)).toBeGreaterThan(0.005)
    expect(rms(left, 2.2, 2.8)).toBeLessThan(0.03)
    expect(
      rms(
        left.map((x, i) => x - right[i]),
        2.2,
        2.8,
      ),
    ).toBeGreaterThan(rms(left, 2.2, 2.8))
    expect(rms(left, 4.1, 6)).toBe(0)
  })

  it('is not there without a sound', () => {
    expect(rms(run(new Float32Array(RATE), () => ({ hiss: 1 }))[0])).toBe(0)
  })
})
