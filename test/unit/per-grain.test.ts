import * as core from '@strudel/core'
import { beforeAll, describe, expect, it } from 'vitest'
import { valuesOf } from '../../src/effects/per-grain'

const { rand, saw, sequence, silence, slowcat } = core as any
const values = (pat: any, from: number, many: number, apart = 1 / 16) => valuesOf(pat, from, many, apart)

describe('perGrain', () => {
  beforeAll(() => void Object.assign(globalThis, { Pattern: core.Pattern }))

  it('gives the steps of a pattern in turn, whatever their rhythm', () => {
    expect(values(sequence(0, 7, 12), 0, 7)).toEqual([0, 7, 12, 0, 7, 12, 0])
    expect(values(sequence(0, [5, 7]), 0, 4)).toEqual([0, 5, 7, 0])
    expect(values(slowcat(0, 7, 12), 0, 4)).toEqual([0, 7, 12, 0])
    expect(values(sequence(0, silence, 7), 0, 4)).toEqual([0, 7, 0, 7])
    expect(values(sequence(0, 7).slow(4), 0, 3)).toEqual([0, 7, 0])
  })

  it('gives a grain the same step from wherever the list starts, also after hours', () => {
    for (const pat of [sequence(0, 7, 12), slowcat(0, sequence(5, 7), 9, 12), sequence(0, 7).slow(4)])
      for (const from of [0, 5, 100_000, -40]) {
        const all = values(pat, from, 60)
        expect(values(pat, from + 17, 43)).toEqual(all.slice(17))
      }
  })

  it('reads one that moves all the time when the grain starts', () => {
    expect(values(saw, 4, 3)).toEqual([4 / 16, 5 / 16, 6 / 16])
    const random = values(rand, 0, 64)
    expect(new Set(random).size).toBeGreaterThan(60)
    expect(random.reduce((a, b) => a + b) / 64).toBeCloseTo(0.5, 0)
    expect(values(rand.range(-1, 1), 0, 64).some((v) => v < 0)).toBe(true)
  })

  it('gives other random numbers a moment later', () => {
    const [now, later] = [valuesOf(rand, 0, 200, 1 / 16), valuesOf(rand, 0, 200, 1 / 16, 0.0037)]
    const together = now.reduce((sum, v, i) => sum + (v - 0.5) * (later[i] - 0.5), 0) / 200 / (1 / 12)
    expect(Math.abs(together)).toBeLessThan(0.3)
  })

  it('has nothing for silence', () => expect(values(silence, 0, 4)).toEqual([]))
})
