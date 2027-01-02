import * as core from '@strudel/core'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { installFeature } from '../../src/feature'
import { installLengths } from '../../src/patterns/lengths'

const { n, note, irand, rand, sequence, signal, silence, slowcat, stack } = core as any
// each note with its start and its end, as a scheduler gets them, which asks for a short time at once
const notes = (pat: any, from = 0, to = 4, step = 0.13) => {
  const row: [value: unknown, begin: number, end: number][] = []
  for (let time = from; time < to; time += step)
    for (const hap of pat.queryArc(time, Math.min(to, time + step), { cyclist: 'cyclist' }))
      if (hap.hasOnset())
        row.push([
          hap.value.n ?? hap.value.note,
          +hap.whole.begin.valueOf().toFixed(4),
          +hap.whole.end.valueOf().toFixed(4),
        ])
  return row
}

describe('lengths', () => {
  beforeAll(() => {
    Object.assign(globalThis, { Pattern: core.Pattern, reify: core.reify })
    installFeature('lengths', installLengths)
  })
  afterAll(() => (globalThis as any).__lengthsCleanup())

  it('plays each step as long as the next value says, and then the next one', () => {
    expect(notes(n(sequence(0, 1, 2)).lengths(sequence(1, 0.5)), 0, 4)).toEqual([
      [0, 0, 1],
      [1, 1, 1.5],
      [2, 1.5, 2.5],
      [0, 2.5, 3],
      [1, 3, 4],
    ])
  })
  it('takes steps in turn, whatever their rhythm, with chords as one and no rests', () => {
    const pat = n(sequence(0, silence, stack(4, 7), slowcat(8, 9))).lengths(slowcat(0.5, 1))
    expect(notes(pat, 0, 4)).toEqual([
      [0, 0, 0.5],
      [4, 0.5, 1.5],
      [7, 0.5, 1.5],
      [8, 1.5, 2],
      [0, 2, 3],
      [4, 3, 3.5],
      [7, 3, 3.5],
      [9, 3.5, 4.5],
    ])
  })
  it('takes signals at the time of each note', () => {
    const [values, lengths] = [irand(100).late(9), rand.range(0.2, 1.4)]
    const haps = n(values).lengths(lengths).queryArc(0, 20)
    expect(haps.length).toBeGreaterThan(14)
    for (const [i, { value, whole }] of haps.entries()) {
      if (i) expect(whole.begin.valueOf()).toBe(haps[i - 1].whole.end.valueOf())
      const at = (pat: any) => pat.queryArc(whole.begin, whole.begin)[0].value
      expect(value.n).toBe(at(values))
      expect(whole.end - whole.begin).toBeCloseTo(at(lengths), 6)
    }
    expect(new Set(haps.map(({ value }: any) => value.n)).size).toBeGreaterThan(10)
  })
  it('gives a control the same random value as the length', () => {
    const lengths = rand.range(0.2, 1.4)
    for (const hap of note('c').lengths(lengths).attack(lengths).queryArc(0, 30))
      if (hap.hasOnset()) expect(hap.value.attack).toBeCloseTo(hap.whole.end.sub(hap.whole.begin).valueOf(), 4)
  })
  it('is the same however it is asked for, also from the middle', () => {
    const make = () => n(irand(100).late(9)).lengths(rand.range(0.1, 1))
    const all = notes(make(), 0, 100)
    expect(notes(make(), 0, 100, 1.7)).toEqual(all)
    expect(notes(make(), 90, 100)).toEqual(all.filter(([, begin]) => begin >= 90))
    // back to the start, after it let go of it
    const pat = make()
    notes(pat, 0, 100)
    expect(notes(pat, 0, 100)).toEqual(all)
  })
  it('gives the parts of a long note, of which only the first one starts it', () => {
    const pat = n(3).lengths(2.5)
    const [part] = pat.queryArc(1, 2)
    expect([part.whole.begin, part.whole.end, part.part.begin, part.part.end].map(Number)).toEqual([0, 2.5, 1, 2])
    expect(part.hasOnset()).toBe(false)
  })
  it('only changes the next notes when a knob moves', () => {
    let length = 1
    const pat = n(sequence(0, 1)).lengths(signal(() => length))
    expect(notes(pat, 0, 1.5)).toEqual([
      [0, 0, 1],
      [1, 1, 2],
    ])
    pat.queryArc(0, 8) // what draws the notes looks ahead, which doesn't settle them
    length = 0.25
    expect(notes(pat, 1.5, 2.5)).toEqual([
      [0, 2, 2.25],
      [1, 2.25, 2.5],
    ])
  })
  it('counts what is long past only once, also before it is played', () => {
    let first = 0
    const count = (state: any) => {
      if (+state.span.begin === 0) first++
      return state
    }
    const make = () => n(irand(100).late(9).segment(3)).withState(count).lengths(rand.range(0.1, 1))
    const all = notes(make(), 0, 205)
    const pat = make()
    first = 0
    for (let time = 200; time < 203; time += 0.5) pat.queryArc(time, time + 2) // what draws the notes
    expect(notes(pat, 200, 205)).toEqual(all.filter(([, begin]) => begin >= 200))
    expect(first).toBe(1)
    // one that looks far ahead leaves what comes before it open
    const other = make()
    other.queryArc(190, 191)
    expect(notes(other, 0, 205)).toEqual(all)
  })
  it('goes on with lengths of nothing, and is silent without notes or lengths', () => {
    expect(notes(n(1).lengths(0), 0, 1)).toHaveLength(64)
    expect(notes(n(1).lengths('x'), 0, 1)).toHaveLength(64)
    expect(notes(silence.lengths(1))).toEqual([])
    expect(notes(n(1).lengths(silence))).toEqual([])
  })
})
