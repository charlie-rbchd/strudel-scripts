import * as core from '@strudel/core'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { installFeature } from '../../src/feature'
import { installChaos, LORENZ, pathOf, ROSSLER } from '../../src/patterns/chaos'

const g = globalThis as any
const at = (pat: any, time: number) => pat.queryArc(time, time)[0].value as number
const average = (values: number[]) => values.reduce((a, b) => a + b) / values.length

describe('chaos', () => {
  beforeAll(() => {
    Object.assign(globalThis, { Pattern: core.Pattern, signal: (core as any).signal })
    installFeature('chaos', installChaos)
  })
  afterAll(() => g.__chaosCleanup())

  it.each([
    ['lorenz', LORENZ],
    ['rossler', ROSSLER],
  ])('%s goes from 0 to 1 without jumps, also where it starts over', (_, attractor) => {
    const path = pathOf(attractor)
    for (const i of [0, 1, 2]) {
      const values = path.map((p) => p[i])
      const steps = values.map((x, n) => Math.abs(x - values.at(n - 1)!))
      expect(values.every((x) => x >= 0 && x <= 1)).toBe(true)
      expect(values.some((x) => x < 0.02) && values.some((x) => x > 0.98)).toBe(true)
      expect(steps[0]).toBeLessThan(0.07)
      expect(steps.every((step) => step < 0.25)).toBe(true)
    }
  })

  it('goes around about once per cycle', () => {
    const { x } = g.rossler
    const values = Array.from({ length: 100 * 32 }, (_, i) => at(x, i / 32))
    const middle = average(values)
    const turns = values.filter((value, i) => i && value > middle && values[i - 1] <= middle).length
    expect(turns).toBeGreaterThan(95)
    expect(turns).toBeLessThan(105)
  })

  it('lets the last output of rossler jump up now and then', () => {
    const values = Array.from({ length: 100 * 32 }, (_, i) => at(g.rossler.z, i / 32))
    expect(values.filter((value) => value < 0.05).length / values.length).toBeGreaterThan(0.8)
    expect(Math.max(...values)).toBeGreaterThan(0.7)
  })

  it('works as any signal, and is always the same', () => {
    const pat = g.lorenz.y.range(100, 200).slow(4).segment(4)
    const values = pat.queryArc(7, 8).map((hap: any) => hap.value)
    expect(values).toHaveLength(4)
    expect(values.every((x: number) => x >= 100 && x <= 200)).toBe(true)
    expect(pat.queryArc(7, 8).map((hap: any) => hap.value)).toEqual(values)
    expect(at(g.lorenz.x, -3)).toBeGreaterThanOrEqual(0)
  })
})
