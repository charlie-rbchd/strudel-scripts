import * as core from '@strudel/core'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { installFeature } from '../../src/feature'
import { installMutate } from '../../src/patterns/mutate'

const { n, irand, reify, signal, time, sequence, slowcat, stack, saw } = core as any
const melody = () => n(irand(100).segment(8))
// the notes of a cycle, as a scheduler gets them, which asks for a short time at once
const notes = (pat: any, cycle = 0, parts = 7) =>
  Array.from({ length: parts }, (_, i) => pat.queryArc(cycle + i / parts, cycle + (i + 1) / parts))
    .flat()
    .filter((hap: any) => hap.hasOnset())
    .map((hap: any) => [+(hap.whole.begin.valueOf() - cycle).toFixed(4), hap.value.n])
    .sort((a: any, b: any) => a[0] - b[0])
const changes = (a: any[], b: any[]) => a.filter(([, value], i) => value !== b[i][1]).length

describe('mutate', () => {
  beforeAll(() => {
    Object.assign(globalThis, { Pattern: core.Pattern, reify, signal })
    installFeature('mutate', installMutate)
  })
  afterAll(() => (globalThis as any).__mutateCleanup())

  it('repeats the first cycle at 0', () => {
    for (const cycle of [0, 1, 50]) expect(notes(melody().mutate(0), cycle)).toEqual(notes(melody()))
  })

  it('replaces every step once at 1, and some of them on the way', () => {
    expect(notes(melody().mutate(1), 5)).toEqual(notes(melody(), 1))
    const some = [0.2, 0.4, 0.6, 0.8].map((amount) => changes(notes(melody().mutate(amount)), notes(melody())))
    expect(some).toEqual([...some].sort())
    expect(some[0]).toBeLessThan(4)
    expect(some[3]).toBeGreaterThan(4)
  })

  it('changes a little at a time as the amount moves, and goes back the same way', () => {
    const drifts = melody().mutate(time.slow(8))
    const cycles = Array.from({ length: 33 }, (_, cycle) => notes(drifts, cycle))
    const steps = cycles.slice(1).map((cycle, i) => changes(cycle, cycles[i]))
    expect(Math.max(...steps)).toBeLessThan(6)
    expect(steps.reduce((a, b) => a + b)).toBeGreaterThan(24) // of 32, as some are replaced by the same note
    expect(changes(cycles[0], cycles[32])).toBeGreaterThan(5)
    const returns = melody().mutate(saw.slow(16).range(0, 4))
    expect(notes(returns, 16)).toEqual(notes(returns))
  })

  it('stays where a knob is', () => {
    let amount = 0
    const pat = melody().mutate(signal(() => amount))
    amount = 2.5
    const held = notes(pat, 9)
    expect(notes(pat, 30)).toEqual(held)
    expect(notes(melody().mutate(2.5), 0)).toEqual(held)
  })

  it('plays the same however it is asked', () => {
    const pat = () => melody().mutate(time.slow(3))
    for (const cycle of [0, 4, 11]) expect(notes(pat(), cycle, 40)).toEqual(notes(pat(), cycle, 1))
  })

  it('keeps chords together, and takes a rhythm along', () => {
    const chords = n(slowcat(stack(0, 1), stack(10, 11)).fast(4).slow(1)).mutate(0.5)
    for (const [at, value] of notes(chords)) {
      const others = notes(chords).filter(([other]) => other === at)
      expect(others.every(([, other]) => other >= 10 === value >= 10)).toBe(true)
    }
    const rhythm = n(slowcat(sequence(0, 1), sequence(0, (core as any).silence, 2, 3)))
    expect(notes(rhythm.mutate(1), 6)).toEqual(notes(rhythm, 1))
  })

  it('loops more cycles when they are squeezed into one', () => {
    const pat = melody().fast(2).mutate(0).slow(2)
    for (const cycle of [0, 1]) expect(notes(pat, cycle + 6)).toEqual(notes(melody(), cycle))
  })

  it('takes little time', () => {
    const pat = melody().mutate(time.slow(8))
    const start = performance.now()
    for (let i = 0; i < 200; i++) pat.queryArc(i * 0.0237, (i + 1) * 0.0237)
    expect(performance.now() - start).toBeLessThan(200)
  })
})
