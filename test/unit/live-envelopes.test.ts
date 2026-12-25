import { describe, expect, it } from 'vitest'
import {
  adsrCurve,
  adsrOf,
  createDrawing,
  levelCurve,
  SYNTH_LEVEL,
  trace,
  type Curve,
} from '../../src/mixer/live-envelopes'

// a parameter that only remembers its ramps
function fakeParam() {
  let points: [number, number][] = []
  const add = (v: number, t: number) => points.push([t, v])
  const param = {
    cancelScheduledValues: (now: number) => (points = points.filter(([t]) => t < now)),
    setValueAtTime: add,
    linearRampToValueAtTime: add,
  } as unknown as AudioParam
  const at = (time: number) => {
    const i = points.findIndex(([t]) => t > time)
    if (i <= 0) return i ? points.at(-1)![1] : 0
    const [[t0, v0], [t1, v1]] = [points[i - 1], points[i]]
    return v0 + ((v1 - v0) * (time - t0)) / (t1 - t0)
  }
  return { param, at, count: () => points.length }
}
const constant = (v: number): Curve => ({ at: () => v, corners: [] })

describe('envelopes', () => {
  it('fill in missing stages like superdough', () => {
    const defaults = [1, 2, 0.5, 3] as [number, number, number, number]
    expect(adsrOf({}, 'lp', defaults)).toEqual(defaults)
    expect(adsrOf({ lpdecay: 0.2 }, 'lp', defaults)).toEqual([0.001, 0.2, 0.001, 0.01])
    expect(adsrOf({ lpattack: 0.2 }, 'lp', defaults)).toEqual([0.2, 0.001, 1, 0.01])
    expect(adsrOf({ lpattack: 0.2, lpdecay: 0.1 }, 'lp', defaults)).toEqual([0.2, 0.1, 0.001, 0.01])
  })

  it('go through their stages', () => {
    const { at } = adsrCurve([1, 1, 0.5, 1], 0, 10, 4, false)
    expect([0, 0.5, 1, 1.5, 2, 3, 4, 4.5, 5, 9].map(at)).toEqual([0, 5, 10, 7.5, 5, 5, 5, 2.5, 0, 0])
  })

  it('are cut short by the end of the note', () => {
    expect([0.5, 1.25].map(adsrCurve([1, 1, 0.5, 1], 0, 10, 0.5, false).at)).toEqual([5, 1.25])
    expect([1.5, 2].map(adsrCurve([1, 1, 0.5, 1], 0, 10, 1.5, false).at)).toEqual([7.5, 3.75])
  })

  it('rise in proportion when they are exponential', () => {
    expect(adsrCurve([1, 1, 1, 1], 100, 1600, 4, true).at(0.5)).toBeCloseTo(400)
  })

  it('never outlast the release that the note started with', () => {
    const level = (release: number, before: number) =>
      levelCurve({ release }, { release: before }, 1, SYNTH_LEVEL, 2).corners.at(-1)
    expect([level(3, 1), level(0.5, 1)]).toEqual([3, 2.5])
  })

  it('without an end are held', () => {
    expect(adsrCurve([1, 1, 0.5, 1], 0, 10, Infinity, false).at(1000)).toBe(5)
  })
})

describe('drawing', () => {
  it('stays close to the curve, with few lines', () => {
    const curve = adsrCurve([0.01, 2, 0.1, 1], 100, 6400, 30, true)
    const points = trace(curve, 0)
    expect(points.length).toBeLessThan(150)
    const { param, at } = fakeParam()
    points.forEach(([t, v]) => param.linearRampToValueAtTime(v, t))
    for (let t = 0; t < 31; t += 0.0137) expect(Math.abs(at(t) / curve.at(t) - 1)).toBeLessThan(0.01)
  })

  it('takes over without a jump, also in the middle of a change', () => {
    const { param, at } = fakeParam()
    const draw = createDrawing(param, 1)
    draw(constant(10), 2)
    expect([2, 2.01, 2.02, 3].map(at).map((v) => +v.toFixed(6))).toEqual([0, 5, 10, 10])
    draw(constant(20), 2.01)
    expect([2.01, 2.02, 2.03].map(at).map((v) => +v.toFixed(6))).toEqual([5, 12.5, 20])
  })

  it('keeps the envelope until a change that is planned for later', () => {
    const { param, at } = fakeParam()
    const draw = createDrawing(param, 0)
    const slope: Curve = { at: (t) => Math.min(t, 10), corners: [10] }
    draw(slope, 1)
    draw(constant(0), 2, 5)
    expect([3, 5, 5.02, 9].map(at).map((v) => +v.toFixed(3))).toEqual([3, 5, 0, 0])
  })

  it('has the new envelope from the start of a note that is still to come', () => {
    const { param, at } = fakeParam()
    createDrawing(param, 3)({ at: (t) => 5 - Math.min(t, 5), corners: [5] }, 2.9)
    expect([3, 4, 8].map(at)).toEqual([5, 4, 0])
  })
})
