import { note } from '@strudel/core'
import { describe, expect, it, vi } from 'vitest'
import {
  evaluate,
  evaluateWithError,
  install,
  press,
  replIds,
  startEvaluation,
  state,
  tracks,
  useMixer,
  values,
  wait,
} from './helpers'

useMixer()

describe('tracks', () => {
  it('lists named and anonymous blocks in order', () => {
    evaluate(tracks('bass', '$', 'hats', '$'))
    expect(mixer.tracks).toEqual(['bass', '$0', 'hats', '$1'])
  })

  it('keeps those that play until the new code is ready, which can wait for something first', () => {
    evaluate(tracks('a', 'b'))
    startEvaluation(() => {})
    wait(1000)
    press('Digit2')
    expect([mixer.tracks, [...state().live.muted]]).toEqual([['a', 'b'], ['b']])
    startEvaluation(tracks('c'))
    expect(mixer.tracks).toEqual(['c'])
  })

  it('keeps those of the last code that worked, also when it was just before one with an error', () => {
    evaluate(tracks('a'))
    startEvaluation(tracks('a', 'b'))
    evaluateWithError(tracks('a'))
    expect(mixer.tracks).toEqual(['a', 'b'])
  })

  it('reads the markers, and hides them from the repl', () => {
    evaluate(tracks('_a', 'b_', 'S$c', 'Snare'))
    expect(mixer.tracks).toEqual(['a', 'b', '$c', 'Snare'])
    expect(replIds()).toEqual(['a', 'b', '$c', 'Snare'])
    expect([...state().live.muted]).toEqual(['a', 'b'])
    expect([...state().live.soloed]).toEqual(['$c'])
  })

  it('applies a marker only when it changes', () => {
    evaluate(tracks('_a'))
    mixer.unmute('a')
    evaluate(tracks('_a'))
    expect(state().live.muted.has('a')).toBe(false)
    evaluate(tracks('a'))
    evaluate(tracks('_a'))
    expect(state().live.muted.has('a')).toBe(true)
  })

  it('stops a muted track from ducking', () => {
    evaluate(() => note('c3').set({ duckorbit: 2, duckdepth: 1 }).p('kick'))
    expect(values('kick')[0]).toMatchObject({ duckorbit: 2, duckdepth: 1 })
    mixer.mute('kick')
    expect(values('kick')[0]).not.toHaveProperty('duckorbit')
    expect(values('kick')[0]).not.toHaveProperty('duckdepth')
  })

  it('tells once what is missing in Strudel, and not before some code has run', () => {
    wait(1000)
    expect(console.warn).not.toHaveBeenCalled()
    evaluate(tracks('a'))
    evaluate(tracks('a'))
    const [[text, missing], ...rest] = vi.mocked(console.warn).mock.calls
    expect([text, rest]).toEqual(['mixer: missing Strudel dependencies:', []])
    expect(missing).toContain('activePattern')
  })

  it('gives Strudel its own way to add a track back when the mixer goes', () => {
    evaluate(tracks('a'))
    const ours = Pattern.prototype.p
    ;(globalThis as any).__mixerCleanup()
    const { value, writable } = Object.getOwnPropertyDescriptor(Pattern.prototype, 'p')!
    expect([typeof value, value === ours, writable]).toEqual(['function', false, true])
  })

  it('keeps mutes when the prebake is evaluated again', () => {
    evaluate(tracks('a', 'b'))
    mixer.mute('b')
    install()
    expect([...state().live.muted]).toEqual(['b'])
    evaluate(tracks('a', 'b'))
    expect(mixer.tracks).toEqual(['a', 'b'])
    expect(document.querySelectorAll('#mixer-dock')).toHaveLength(1)
  })
})
