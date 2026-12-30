import { describe, expect, it } from 'vitest'
import { createSteps, type StepsParams } from '../../src/effects/steps'

const RATE = 48000
const BLOCK = 128
const run = (seconds: number, params: Partial<StepsParams> = {}, from = 0) => {
  const p: StepsParams = {
    begin: from,
    end: 1e9,
    time: from,
    phaseoffset: 0,
    curve: 1,
    min: -1e9,
    max: 1e9,
    frequency: [8],
    depth: [1],
    dcoffset: [0],
    ...params,
  }
  const steps = createSteps(RATE)
  const out: number[] = []
  for (let frame = Math.round(from * RATE) + BLOCK; out.length < seconds * RATE; frame += BLOCK) {
    const output = [new Float32Array(BLOCK)]
    if (steps([], output, p, frame) === false) break
    out.push(...output[0])
  }
  return out
}
// the value in the middle of each step
const values = (out: number[], hz = 8) =>
  Array.from({ length: Math.floor((out.length / RATE) * hz) }, (_, i) => out[Math.round(((i + 0.5) / hz) * RATE)])

describe('steps', () => {
  it('holds a value for each step, and jumps to the next', () => {
    const out = run(1)
    const jumps = out.filter((x, i) => i && Math.abs(x - out[i - 1]) > 1e-4).length
    expect(jumps).toBeLessThan(8 * 0.01 * RATE)
    expect(new Set(values(out)).size).toBe(8)
  })

  it('is anywhere between 0 and 1, and as far as the depth and the offset say', () => {
    const all = values(run(20))
    expect(all.reduce((a, b) => a + b) / all.length).toBeCloseTo(0.5, 0)
    expect([Math.min(...all) < 0.1, Math.max(...all) > 0.9]).toEqual([true, true])
    const moved = values(run(20, { depth: [100], dcoffset: [-0.5] }))
    moved.forEach((x, i) => expect(x).toBeCloseTo((all[i] - 0.5) * 100, 1))
    expect(Math.max(...values(run(5, { max: 0.5 })))).toBe(0.5)
  })

  it('has the same steps for each note, whenever it starts', () => {
    const all = values(run(3))
    values(run(1, {}, 2)).forEach((x, i) => expect(x).toBeCloseTo(all[16 + i], 5))
    // one that starts a bit early for its step
    const [first] = run(0.01, { time: 1.9999 }, 2)
    expect(first).toBeCloseTo(all[16], 5)
    values(run(1, { phaseoffset: 16 })).forEach((x, i) => expect(x).toBeCloseTo(all[16 + i], 5))
  })

  it('ends with its note', () => {
    expect(run(1, { end: 0.5 }).length / RATE).toBeCloseTo(0.5, 2)
  })
})
