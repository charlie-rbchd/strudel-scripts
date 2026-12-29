import * as core from '@strudel/core'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { installFeature } from '../../src/feature'
import { installStrum } from '../../src/patterns/strum'

const { note, reify, sequence, stack, slowcat } = core as any
const CPS = 0.5
const chord = (...notes: unknown[]) => note(stack(...notes))
// the notes as a scheduler gets them, which asks for a short time at once
const played = (pat: any, cycles = 1, steps = 20) =>
  Array.from({ length: cycles * steps }, (_, i) => pat.queryArc(i / steps, (i + 1) / steps, { _cps: CPS }))
    .flat()
    .filter((hap: any) => hap.hasOnset())
    .map((hap: any) => [hap.value.note, Math.round((hap.whole.begin.valueOf() / CPS) * 1000)])
    .sort((a: any, b: any) => a[1] - b[1])

describe('strum', () => {
  beforeAll(() => {
    Object.assign(globalThis, { Pattern: core.Pattern, reify })
    installFeature('strum', installStrum)
  })
  afterAll(() => (globalThis as any).__strumCleanup())

  it('starts the notes of a chord one after the other, up and down', () => {
    expect(played(chord('c', 'e', 'g').strum(0.2))).toEqual([
      ['c', 0],
      ['e', 100],
      ['g', 200],
    ])
    expect(played(chord('c', 'e', 'g').strum(-0.2))).toEqual([
      ['g', 0],
      ['e', 100],
      ['c', 200],
    ])
  })

  it('takes each stroke from a pattern, and the rhythm from the chords', () => {
    const chords = note(slowcat(stack('c', 'e'), stack('d', 'f'))).struct(sequence(true, false, true, true))
    const strokes = sequence(0.1, -0.1).fast(2)
    expect(played(chords.strum(strokes), 2)).toEqual([
      ['c', 0],
      ['e', 100],
      ['c', 1000],
      ['e', 1100],
      ['e', 1500],
      ['c', 1600],
      ['d', 2000],
      ['f', 2100],
      ['d', 3000],
      ['f', 3100],
      ['f', 3500],
      ['d', 3600],
    ])
  })

  it('plays each note once, however it is asked for them', () => {
    const pat = chord('c', 'e', 'g', 'b').fast(4).strum(0.35)
    expect(played(pat, 2, 7)).toEqual(played(pat, 2, 64))
    expect(played(pat, 2, 7).length).toBe(2 * 16)
  })

  it('takes little time, or Strudel would skip what comes next', () => {
    const pat = note(slowcat(stack('e', 'b', 'e', 'g', 'b', 'e'), stack('d', 'a', 'd', 'f'))).strum(0.6)
    const start = performance.now()
    for (let i = 0; i < 100; i++) pat.queryArc(i * 0.02, (i + 1) * 0.02, { _cps: 0.4 })
    expect(performance.now() - start).toBeLessThan(100) // it was hundreds with fractions made from any number
  })

  it('leaves the rest alone', () => {
    expect(played(chord('c').strum(0.2))).toEqual([['c', 0]])
    expect(played(chord('c', 'e').strum(0))).toEqual(played(chord('c', 'e')))
    expect(played(note(sequence('c', 'e')).strum(0.2))).toEqual(played(note(sequence('c', 'e'))))
    const [first, last] = chord('c', 'e').strum(0.2).queryArc(0, 2, { _cps: CPS })
    for (const hap of [first, last]) expect(hap.duration.valueOf()).toBe(1)
  })
})
