import { describe, expect, it } from 'vitest'
import { createLevel } from '../../src/effects/level'

const RATE = 48000
const block = (value: number) => [0, 1].map(() => new Float32Array(128).fill(value))
const play = (steps: [input: number, level: number][]) => {
  const run = createLevel(RATE)
  return steps.map(([input, level]) => {
    const output = block(0)
    run(block(input), output, { level })
    return output
  })
}

describe('level', () => {
  it('leaves the sound as it is at 1, and is silent at 0', () => {
    expect(play([[0.5, 1]])[0]).toEqual(block(0.5))
    expect(play([[0.5, 0]])[0]).toEqual(block(0))
  })

  it('glides to another level, the same on both sides, and gets there', () => {
    const steps = play([[0.5, 1], ...Array.from({ length: 30 }, (): [number, number] => [0.5, 0])])
    const [left, right] = [0, 1].map((side) => steps.flatMap((x) => [...x[side]]))
    expect(left).toEqual(right)
    expect(Math.max(...left.map((x, i) => (i ? Math.abs(x - left[i - 1]) : 0)))).toBeLessThan(0.005)
    expect(left.at(-1)).toBe(0)
  })

  it('follows a modulator at once, also below 0', () => {
    const by = Float32Array.from({ length: 128 }, (_, i) => (i % 2 ? 0.5 : -2))
    const output = block(0)
    createLevel(RATE)(block(0.5), output, { level: 1, levelby: by })
    expect([...output[0].subarray(0, 4)]).toEqual([-0.5, 0.75, -0.5, 0.75])
  })

  it('jumps in a silence, so that a note starts at its own level', () => {
    const [, , note] = play([[0.5, 1], [0, 0.2], [0.5, 0.2]]) // prettier-ignore
    expect(note[0][0]).toBeCloseTo(0.1, 5)
  })
})
