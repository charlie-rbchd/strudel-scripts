import * as core from '@strudel/core'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { installFeature } from '../../src/feature'
import { installTie } from '../../src/patterns/tie'

const { Fraction, Hap, TimeSpan, note, pure, reify, saw, sequence, signal, silence, slowcat, stack } = core as any

describe('tie', () => {
  beforeAll(() => {
    Object.assign(globalThis, { Pattern: core.Pattern, reify })
    installFeature('tie', installTie)
  })
  afterAll(() => (globalThis as any).__tieCleanup())

  // each note with its beginning and its end, for a pattern that is asked for a short time at once
  const played = (pat: any, cycles = 1, { from = 0, parts = 16, controls = {} } = {}) =>
    Array.from({ length: cycles * parts }, (_, i) => pat.queryArc(from + i / parts, from + (i + 1) / parts, controls))
      .flat()
      .filter((hap: any) => hap.hasOnset())
      .map((hap: any) => `${hap.value.note ?? hap.value} ${+hap.whole.begin.valueOf()}-${+hap.whole.end.valueOf()}`)
  const cyclist = { controls: { cyclist: 'cyclist' } }

  for (const [who, options] of Object.entries({ 'the scheduler': cyclist, 'anyone else': {} }))
    describe('for ' + who, () => {
      it('joins equal notes that follow each other, and nothing else', () => {
        expect(played(note(sequence('c', 'c', 'e', 'c')).tie(), 1, options)).toEqual([
          'c 0-0.5',
          'e 0.5-0.75',
          'c 0.75-1.5',
        ])
        expect(played(note(sequence('c', silence, 'c', 'c')).tie(), 1, options)).toEqual(['c 0-0.25', 'c 0.5-1.25'])
        expect(played(sequence(1, 1, 2, 2).tie(), 1, options)).toEqual(['1 0-0.5', '2 0.5-1'])
      })

      it('goes on over the end of a cycle, and starts again with each phrase', () => {
        expect(played(note(slowcat('c', 'c', 'e', 'e')).tie(), 8, options)).toEqual([
          'c 0-2',
          'e 2-4',
          'c 4-6',
          'e 6-8',
        ])
        expect(played(note(pure('c').segment(8)).tie(), 8, options)).toEqual(['c 0-4', 'c 4-8'])
      })

      it('joins notes that are off the grid too', () => {
        const eighths = note(pure('c').fast(2))
        expect(played(eighths.late(1 / 16).tie(), 8, options)).toEqual(['c 0.0625-4.0625', 'c 4.0625-8.0625'])
        expect(played(eighths.early(1 / 16).tie(), 8, options)).toEqual(['c 0.4375-4.4375', 'c 4.4375-8.4375'])
        expect(played(note(pure('c').slow(3)).tie(), 12, options)).toEqual(['c 0-6', 'c 6-9', 'c 9-12'])
        const moved = note(slowcat('c', 'c', 'e'))
          .late(0.5)
          .tie()
        expect(played(moved, 5, options)).toEqual(['c 0.5-2.5', 'e 2.5-3.5', 'c 3.5-4.5', 'c 4.5-5.5'])
      })

      it('leaves notes without a length alone', () => {
        const now = new TimeSpan(Fraction(0.5), Fraction(0.5))
        const pat = new core.Pattern(({ span }: any) =>
          span.begin < 0.5 && span.end > 0.5 ? [new Hap(now, now, { note: 'c' })] : [],
        )
        expect(played(pat.tie(), 1, { ...options, parts: 1 })).toEqual(['c 0.5-0.5'])
      })

      it('keeps the notes that two chords share', () => {
        const chords = slowcat(stack('c', 'e', 'g'), stack('c', 'e', 'a'), stack('d', 'f', 'a'))
        expect(played(note(chords).tie(), 2, options)).toEqual(['c 0-2', 'e 0-2', 'g 0-1', 'a 1-3'])
      })
    })

  it('gives the same notes for any time that it is asked for', () => {
    const pat = note(
      saw
        .slow(3)
        .range(0, 5)
        .segment(16)
        .fmap((x: number) => Math.floor(x)),
    ).tie()
    const all = played(pat, 8)
    expect(played(pat, 8, { parts: 3 })).toEqual(all)
    expect(played(pat, 8, { parts: 1 })).toEqual(all)
    expect(played(pat, 2, { from: 5 })).toEqual(all.filter((x) => /^\d+ [56]/.test(x)))
    const [middle] = pat.queryArc(1, 1.01)
    expect([middle.hasOnset(), middle.whole.begin.valueOf() < 1]).toEqual([false, true])
  })

  it('leaves signals alone, and takes the settings of the first step', () => {
    expect(saw.tie().queryArc(0.5, 0.5)[0].value).toBe(0.5)
    const [first, ...rest] = note(sequence('c', 'c')).gain(sequence(0.2, 0.8)).tie().queryArc(0, 1)
    expect([first.value.gain, rest]).toEqual([0.2, []])
    expect(note(sequence('c', 'c')).s(sequence('sine', 'saw')).tie().queryArc(0, 1)).toHaveLength(2)
  })

  it('starts a note at once when a knob brings it, and not again what plays already', () => {
    let knob = 'c'
    const pat = note(signal(() => knob).segment(8)).tie()
    expect(played(pat, 1, cyclist)).toEqual(['c 0-4'])
    knob = 'e'
    expect(played(pat, 1, { from: 1, ...cyclist })).toEqual(['e 1-4'])
    knob = 'c'
    expect(played(pat, 3, { from: 2, ...cyclist })).toEqual(['c 4-8']) // the first one lasts until then
    // what was planned stays as it is
    knob = 'g'
    expect(played(pat, 1, { from: 4 })).toEqual(['c 4-8'])
  })

  it('starts over when the scheduler does', () => {
    const pat = note(sequence('c', 'c', 'e', 'e')).tie()
    const once = played(pat, 2, cyclist)
    expect(played(pat, 2, cyclist)).toEqual(once)
  })
})
