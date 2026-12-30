import * as core from '@strudel/core'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { installFeature } from '../../src/feature'
import { byImportance, installOpen, nearest } from '../../src/patterns/open'

const { n, note, reify, sequence, silence, noteToMidi, State, TimeSpan } = core as any
const C_MINOR = ['C3', 'D3', 'Eb3', 'F3', 'G3', 'Ab3', 'Bb3']
const names = (scale: string) =>
  byImportance(scale.split(' '))
    .map(({ pitch }) => pitch)
    .join(' ')

describe('open', () => {
  beforeAll(() => {
    // Strudel's own is in a package that the tests don't have
    core.Pattern.prototype.scale = function (this: any, name: string) {
      const step = (i: number) => C_MINOR[((i % 7) + 7) % 7].replace('3', String(3 + Math.floor(i / 7)))
      return this.withHap((hap: any) => {
        const value = hap.value.note ?? hap.value.n ?? hap.value
        const name3 = typeof value === 'number' ? step(value) : value
        return hap
          .withValue((v: any) => (typeof v === 'object' ? { note: name3 } : name3))
          .setContext({ ...hap.context, scale: name })
      })
    }
    Object.assign(globalThis, { Pattern: core.Pattern, reify, noteToMidi })
    installFeature('open', installOpen)
  })
  afterAll(() => {
    ;(globalThis as any).__openCleanup()
    delete core.Pattern.prototype.scale
  })
  const played = (pat: any, cycle = 0) =>
    pat
      .queryArc(cycle, cycle + 1)
      .map((hap: any) => hap.value.note ?? hap.value)
      .join(' ')
  const line = () => n(sequence(0, 1, 2, 3, 4, 5, 6, 7)).scale('C minor')

  it('starts with the root, the fifth, the third and the seventh', () => {
    expect(names('C3 D3 Eb3 F3 G3 Ab3 Bb3')).toBe('C G Eb Bb D F Ab')
    expect(names('F#3 G#3 A#3 B3 C#4 D#4 E#4')).toBe('F# C# A# E# G# B D#')
    expect(names('A3 C4 D4 E4 G4')).toBe('A E C G D')
  })

  it('leaves the notes between the others for last', () => {
    expect(names('C3 Eb3 F3 Gb3 G3 Bb3')).toBe('C G Eb Bb F Gb') // blues
  })

  it('finds the nearest note in any octave, and the higher one of two', () => {
    const fifths = byImportance(C_MINOR).slice(0, 2)
    expect([48, 51, 52, 53, 57, 58, 59, 47, 36, 0].map((midi) => nearest(midi, fifths))).toEqual([
      'C3',
      'C3',
      'G3',
      'G3',
      'G3',
      'C4',
      'C4',
      'C3',
      'C2',
      'C-1',
    ])
  })

  it('opens the scale with the number, and keeps the shape', () => {
    expect(played(line().open(1))).toBe('C3 C3 C3 C3 C4 C4 C4 C4')
    expect(played(line().open(3))).toBe('C3 Eb3 Eb3 G3 G3 G3 C4 C4')
    expect(played(line().open(7))).toBe(played(line()))
    expect(played(line().open(99))).toBe(played(line()))
    expect(played(line().open(0))).toBe(played(line().open(1)))
  })

  it('goes from one to the next a step at a time, and stays the same in each cycle', () => {
    const [from, to] = [played(line().open(1)), played(line().open(2))].map((x) => x.split(' '))
    let last = 0
    for (const amount of [1, 1.2, 1.4, 1.6, 1.8, 2]) {
      const now = played(line().open(amount)).split(' ')
      now.forEach((x: string, i: number) => expect([from[i], to[i]]).toContain(x))
      const moved = now.filter((x: string, i: number) => x !== from[i]).length
      expect(moved).toBeGreaterThanOrEqual(last)
      last = moved
      expect(played(line().open(amount), 5)).toBe(now.join(' '))
    }
  })

  it('takes a pattern, and leaves the notes alone where that rests', () => {
    expect(played(line().open(sequence(1, 7)))).toBe('C3 C3 C3 C3 G3 Ab3 Bb3 C4')
    expect(played(line().open(sequence(1, silence)))).toBe('C3 C3 C3 C3 G3 Ab3 Bb3 C4')
  })

  it('works on notes without a control too, and needs a scale', () => {
    expect(played(sequence(1, 2).scale('C minor').open(1))).toBe('C3 C3')
    expect(() =>
      note('c3')
        .open(1)
        .query(new State(new TimeSpan(0, 1))),
    ).toThrow('needs a scale')
  })
})
