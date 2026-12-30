import * as core from '@strudel/core'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { installFeature } from '../../src/feature'
import { installTie } from '../../src/patterns/tie'
import { installTrail } from '../../src/patterns/trail'

const { note, reify, saw, sequence, signal, silence, slowcat, stack } = core as any

describe('trail', () => {
  beforeAll(() => {
    Object.assign(globalThis, { Pattern: core.Pattern, reify })
    installFeature('trail', installTrail)
    installFeature('tie', installTie)
  })
  afterAll(() => {
    ;(globalThis as any).__trailCleanup()
    ;(globalThis as any).__tieCleanup()
  })

  // the notes of each step, the newest first
  const steps = (pat: any, from = 0, to = from + 1) => {
    const found = new Map<number, string[]>()
    for (const hap of pat.queryArc(from, to).filter((hap: any) => hap.hasOnset())) {
      const start = +hap.whole.begin.valueOf()
      found.set(start, [...(found.get(start) ?? []), hap.value.note ?? hap.value])
    }
    return [...found].sort(([a], [b]) => a - b).map(([, notes]) => notes.join(' '))
  }
  const line = () => sequence('c', 'e', 'g', 'b')

  it('plays each step with those before it, from an empty row on', () => {
    expect(steps(line().trail(3))).toEqual(['c', 'e c', 'g e c', 'b g e'])
    expect(steps(line().trail(3), 1)).toEqual(['c b g', 'e c b', 'g e c', 'b g e'])
    expect(steps(line().trail(1), 1)).toEqual(['c', 'e', 'g', 'b'])
  })

  it('counts steps, not time', () => {
    expect(steps(sequence('c', silence, ['e', 'g'], silence).trail(2), 1)).toEqual(['c g', 'e c', 'g e'])
    expect(steps(line().slow(16).trail(3), 12, 13)).toEqual(['b g e'])
    const [now, before] = sequence('c', ['e', 'g']).trail(2).queryArc(0.5, 0.75)
    expect([before.value, before.whole.equals(now.whole)]).toEqual(['c', true])
  })

  it('takes a chord as one step', () => {
    expect(steps(slowcat(stack('c', 'e'), stack('d', 'f'), 'g').trail(2), 1, 3)).toEqual(['d f c e', 'g d f'])
  })

  it('gives each step of the row to a function, with its number', () => {
    const sounds = ['sine', 'saw']
    const pat = note(line()).trail(2, (x: any, i: number) => x.s(sounds[i]))
    expect(pat.queryArc(0.25, 0.5).map(({ value }: any) => [value.note, value.s])).toEqual([
      ['e', 'sine'],
      ['c', 'saw'],
    ])
    const late = line().trail(2, (x: any, i: number) => x.late(i / 8))
    expect(late.queryArc(0.375, 0.4).map((hap: any) => [hap.value, hap.hasOnset()])).toEqual([
      ['e', false],
      ['c', true],
    ])
  })

  it('follows a pattern or a knob for the number of steps', () => {
    let knob = 1
    const pat = line().trail(signal(() => knob))
    expect(steps(pat, 1)).toEqual(['c', 'e', 'g', 'b'])
    knob = 2.2
    expect(steps(pat, 1)).toEqual(['c b', 'e c', 'g e', 'b g'])
    expect(steps(line().trail(sequence(1, 3)), 1)).toEqual(['c', 'e', 'g e c', 'b g e'])
    expect(steps(line().trail(0))).toEqual([])
  })

  it('gives the same notes for any time that it is asked for', () => {
    const pat = line().trail(3)
    const parts = Array.from({ length: 10 }, (_, i) => steps(pat, 1 + i / 10, 1 + (i + 1) / 10)).flat()
    expect(parts).toEqual(steps(pat, 1))
    expect(pat.queryArc(1.3, 1.4).map((hap: any) => [hap.value, hap.hasOnset()])).toEqual([
      ['e', false],
      ['c', false],
      ['b', false],
    ])
  })

  it('leaves signals alone', () => {
    expect(
      saw
        .trail(3)
        .queryArc(0.5, 0.5)
        .map((hap: any) => hap.value),
    ).toEqual([0.5])
  })

  it('lets each note ring for as long as it is in the row, with tie', () => {
    const lengths = note(line())
      .trail(3)
      .tie()
      .queryArc(1, 2)
      .filter((hap: any) => hap.hasOnset())
      .map((hap: any) => `${hap.value.note} ${hap.whole.end.valueOf() - hap.whole.begin.valueOf()}`)
    expect(lengths).toEqual(['c 0.75', 'e 0.75', 'g 0.75', 'b 0.75'])
  })
})
