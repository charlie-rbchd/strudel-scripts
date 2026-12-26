import { describe, expect, it } from 'vitest'
import { createGate } from '../../src/live-input/gate'
import { RATE } from './voice'

const BLOCK = 128
const gated = (input: Float32Array, level: number) => {
  const pass = createGate(RATE)
  const output = new Float32Array(input.length)
  for (let i = 0; i + BLOCK <= input.length; i += BLOCK)
    pass([input.subarray(i, i + BLOCK)], [output.subarray(i, i + BLOCK)], level)
  return output
}
const loud = (x: Float32Array, from = 0, to = x.length / RATE) =>
  10 * Math.log10(x.subarray(from * RATE, to * RATE).reduce((sum, v) => sum + v * v, 1e-12) / ((to - from) * RATE))
const hum = (level: number, hz = 120) =>
  Float32Array.from(
    { length: RATE },
    (_, i) => Math.SQRT2 * 10 ** (level / 20) * Math.sin((2 * Math.PI * hz * i) / RATE),
  )

describe('the gate', () => {
  it('is silent below its level', () => {
    expect(loud(gated(hum(-50), -45), 0.5)).toBeLessThan(-100)
  })

  it.each([70, 120, 600])('leaves what is above it as it is (%d Hz)', (hz) => {
    expect(loud(gated(hum(-40, hz), -45), 0.2)).toBeCloseTo(-40, 1)
  })

  it('lets everything through at -100', () => {
    expect(gated(hum(-110), -100).subarray(0, RATE - BLOCK)).toEqual(hum(-110).subarray(0, RATE - BLOCK))
  })

  it('stays open a little below it, so that it does not flutter', () => {
    const fading = hum(-40).map((v, i) => (i < RATE / 2 ? v : v * 0.4)) // down to -48 dB
    expect(loud(gated(fading, -45), 0.7, 0.99)).toBeCloseTo(-48, 0)
  })

  it('opens for both channels when one of them is loud enough', () => {
    const [left, right] = [hum(-20), hum(-60)]
    const output = [new Float32Array(RATE), new Float32Array(RATE)]
    createGate(RATE)([left, right], output, -45)
    expect(output.map((channel) => Math.round(loud(channel)))).toEqual([-20, -60])
  })

  it('stays open between words, and opens in a moment', () => {
    const words = hum(-20).map((v, i) => (i > 0.5 * RATE && i < 0.55 * RATE ? 0 : v))
    expect(loud(gated(words, -45), 0.55, 0.6)).toBeCloseTo(-20, 1)
    const late = hum(-20).map((v, i) => (i < 0.5 * RATE ? 0 : v))
    expect(loud(gated(late, -45), 0.51, 0.53)).toBeCloseTo(-20, 0)
  })
})
