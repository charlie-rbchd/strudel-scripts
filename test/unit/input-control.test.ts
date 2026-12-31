import * as core from '@strudel/core'
import { describe, expect, it, vi } from 'vitest'
import { closest } from '../../src/live-input/follow'
import { createMeter, createSteady } from '../../src/live-input/meter'
import { useMixer } from './helpers'
import { RATE } from './voice'

const metered = (level: number, seconds: number) => {
  const hear = createMeter(RATE)
  let last = 0
  for (let i = 0; i < seconds * RATE; i += 128)
    last = hear(
      Float32Array.from(
        { length: 128 },
        (_, k) => Math.SQRT2 * 10 ** (level / 20) * Math.sin((2 * Math.PI * 200 * (i + k)) / RATE),
      ),
    )
  return last
}

describe('the meter', () => {
  it('goes from 0 at -50 dB to 1 at -10 dB', () => {
    expect(metered(-60, 0.5)).toBe(0)
    expect(metered(-30, 0.5)).toBeGreaterThan(0.45)
    expect(metered(-30, 0.5)).toBeLessThan(0.6)
    expect(metered(-3, 0.5)).toBe(1)
  })
  it('is there within a few hundredths of a second', () => {
    expect(metered(-20, 0.03)).toBeCloseTo(metered(-20, 0.5), 1)
  })
})

describe('the steady pitch', () => {
  const steadied = (pitches: number[]) => pitches.map(createSteady())
  const times = (n: number, pitch: number) => Array<number>(n).fill(pitch)
  it('leaves out a stray at the end', () => {
    expect(steadied([...times(9, 69), 45, 45, 45, 0]).slice(6)).toEqual([69, 69, 69, 69, 69, 69, 0])
  })
  it('follows slides at once, and jumps a moment later', () => {
    expect(steadied([...times(6, 60), 60.5, 61.2, ...times(6, 67)]).slice(5)).toEqual([
      60,
      60.5,
      61.2,
      ...times(5, 61.2),
      67,
    ])
  })
})

describe('the closest note', () => {
  const C_MINOR_PENTATONIC = (1 << 0) | (1 << 3) | (1 << 5) | (1 << 7) | (1 << 10)
  it.each([
    [69, 70],
    [60.4, 60],
    [61.6, 63],
    [47.2, 48],
    [59.4, 60],
  ])('of %d is %d', (pitch, note) => expect(closest(pitch, C_MINOR_PENTATONIC, 0)).toBe(note))
  it('stays where it was while the pitch is about halfway to another', () => {
    expect(closest(61.55, C_MINOR_PENTATONIC, 60)).toBe(60)
    expect(closest(61.7, C_MINOR_PENTATONIC, 60)).toBe(63)
  })
})

describe('the signals', () => {
  useMixer()
  const events = (pat: any) => pat.queryArc(0, 1).map((h: any) => h.value)

  it('has the lowest level, and no notes, while nothing is sung', () => {
    expect(events((core.s('sine*2') as any).lpf(inputLevel(200, 4000)))[0].cutoff).toBe(200)
    expect(events((core.s('sine') as any).note(inputPitch()))).toEqual([])
    expect(events((core.s('sine') as any).note(inputPitch('C:minor')))).toEqual([])
  })
  it('only knows the pitch of the live input', () => {
    expect(events((core.s('sine') as any).note(pitchOf(core.reify('liveinput'))))).toEqual([])
    expect(() => pitchOf('drums')).toThrow("pitchOf only follows 'liveinput'")
  })
  it('warns about a range that a log curve can not have', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect(events((core.s('sine') as any).lpf(inputLevel(0, 4000, 'log')))[0].cutoff).toBe(0)
    expect(warn).toHaveBeenCalledOnce()
  })
})
