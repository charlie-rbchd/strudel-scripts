import * as core from '@strudel/core'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { installFeature } from '../../src/feature'
import { installBranch } from '../../src/patterns/branch'

const { n, s, irand, reify, sequence, signal, silence, slowcat } = core as any
// the notes of a cycle by their eighths, as a scheduler gets them, which asks for a short time at once
const notes = (pat: any, cycle = 0, parts = 7) => {
  const row = Array<unknown>(8).fill('~')
  for (let i = 0; i < parts; i++)
    for (const hap of pat.queryArc(cycle + i / parts, cycle + (i + 1) / parts))
      if (hap.hasOnset()) row[(hap.whole.begin.valueOf() - cycle) * 8] = hap.value.n ?? hap.value.s ?? hap.value
  return row.join(' ')
}
const cycles = (pat: any, count: number) => Array.from({ length: count }, (_, i) => notes(pat, i))
const melody = () => n(sequence(0, 2, 4, 1, 5, 3, 2, 7))

describe('branch', () => {
  beforeAll(() => {
    Object.assign(globalThis, { Pattern: core.Pattern, reify })
    installFeature('branch', installBranch)
  })
  afterAll(() => (globalThis as any).__branchCleanup())

  it('makes each variation from the one before, and then starts over', () => {
    const first = ['0 2 4 1 5 3 2 7', '2 4 6 3 7 5 4 9', '9 4 5 7 3 6 4 2', '11 6 7 9 5 8 6 4']
    expect(cycles(melody().branch(3), 8)).toEqual([...first, ...first])
    const last = ['0 2 4 1 5 3 2 7', '5 3 2 7 0 2 4 1', '2 4 5 0 7 5 3 6', '7 5 3 6 2 4 5 0']
    expect(cycles(melody().branch(3, 7), 4)).toEqual(last)
  })
  it('has another melody for each path, and goes around when there is none', () => {
    const all = Array.from({ length: 8 }, (_, path) => cycles(melody().branch(3, path), 4).join())
    expect(new Set(all).size).toBe(8)
    expect(cycles(melody().branch(3, 8), 4).join()).toBe(all[0])
    expect(cycles(melody().branch(3, -1), 4).join()).toBe(all[7])
  })
  it('stays on a path until the next time around, unless a knob moves it', () => {
    const changing = melody().branch(3, slowcat(0, 1, 2, 3, 7))
    expect(cycles(changing, 4)).toEqual(cycles(melody().branch(3, 0), 4))
    expect(cycles(changing, 8).slice(4)).toEqual(cycles(melody().branch(3, 7), 4))
    let path = 0
    const pat = melody().branch(
      3,
      signal(() => path),
    )
    path = 7
    expect(notes(pat, 2)).toBe(notes(melody().branch(3, 7), 2))
  })
  it('takes the next cycle of the melody each time around', () => {
    const changing = () => n(irand(100).segment(8))
    const pat = changing().branch(1)
    expect(notes(pat, 0)).toBe(notes(changing(), 0))
    expect(notes(pat, 2)).toBe(notes(changing(), 1))
    expect(notes(pat, 3)).not.toBe(notes(changing(), 3))
  })
  it('keeps rests and the length of notes', () => {
    const pat = n(sequence(0, silence, sequence(3, 4), 5)).branch(2)
    expect(cycles(pat, 3)).toEqual(['0 ~ ~ ~ 3 4 5 ~', '2 ~ ~ ~ 5 6 7 ~', '7 ~ 6 5 ~ ~ 2 ~'])
    const [last] = pat.queryArc(2, 2.1)
    expect(last.whole.end.valueOf()).toBe(2.25)
  })
  it('only moves sounds in time, and plain numbers as notes', () => {
    expect(cycles(s(sequence('bd', 'hh', 'sd', 'cp')).branch(2, 0), 3)).toEqual([
      'bd ~ hh ~ sd ~ cp ~',
      'bd ~ hh ~ sd ~ cp ~',
      'cp ~ sd ~ hh ~ bd ~',
    ])
    expect(notes(sequence(0, 1).branch(1), 1)).toBe('2 ~ ~ ~ 3 ~ ~ ~')
    expect(cycles(silence.branch(3, 7), 4).every((row) => /^[~ ]+$/.test(row))).toBe(true)
  })
  it('is the melody itself without variations', () => {
    expect(cycles(melody().branch(0), 2)).toEqual(cycles(melody(), 2))
  })
})
