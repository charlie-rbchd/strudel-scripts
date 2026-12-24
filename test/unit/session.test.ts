import { describe, expect, it } from 'vitest'
import { evaluate, install, press, releaseAlt, state, tracks, useMixer } from './helpers'

useMixer()

const muted = () => [...state().live.muted]

describe('save, revert and restore', () => {
  it('reverts to the saved mix, and restores what was there', () => {
    evaluate(tracks('a', 'b'))
    mixer.mute('a')
    mixer.save()
    mixer.mute('b')
    mixer.revert()
    expect(muted()).toEqual(['a'])
    mixer.restore()
    expect(muted()).toEqual(['a', 'b'])
    mixer.restore() // and back
    expect(muted()).toEqual(['a'])
  })
})

describe('prepared mode', () => {
  it('queues changes until alt is released', () => {
    evaluate(tracks('a', 'b'))
    mixer.setMode('prepared')
    press('Digit1')
    press('Digit2')
    expect(muted()).toEqual([])
    releaseAlt()
    expect(muted()).toEqual(['a', 'b'])
  })

  it('cancels them with escape', () => {
    evaluate(tracks('a'))
    mixer.setMode('prepared')
    press('Digit1')
    press('Escape')
    releaseAlt()
    expect(muted()).toEqual([])
  })

  it('saves at once, without what is queued', () => {
    evaluate(tracks('a', 'b'))
    mixer.mute('a')
    mixer.setMode('prepared')
    press('Digit2')
    press('KeyS')
    expect(state().scenes[1]).toMatchObject({ muted: ['a'] })
    releaseAlt()
    expect(muted()).toEqual(['a', 'b'])
    expect(state().scenes[1]).toMatchObject({ muted: ['a'] })
  })

  it('applies what is queued when the mode changes', () => {
    evaluate(tracks('a'))
    mixer.setMode('prepared')
    press('Digit1')
    mixer.setMode('immediate')
    expect(muted()).toEqual(['a'])
  })
})

describe('preferences', () => {
  it('survive a page reload', () => {
    mixer.setMode('momentary')
    mixer.setFillQuant('step', 8)
    mixer.setShotLen(2)
    delete (globalThis as any).__mixerState
    install()
    expect(state()).toMatchObject({ mode: 'momentary', fillQuant: 'step', fillSteps: 8, shotLen: 2 })
  })

  it('ignore values of the wrong type, and read the mode of older versions', () => {
    localStorage.setItem('mixer-prefs', JSON.stringify({ prepared: true, shotLen: 'two', hidden: true, unknown: 1 }))
    delete (globalThis as any).__mixerState
    install()
    expect(state()).toMatchObject({ mode: 'prepared', shotLen: 1, hidden: true })
    expect(state()).not.toHaveProperty('unknown')
  })

  it('fall back to the defaults when storage is unreadable', () => {
    localStorage.setItem('mixer-prefs', '{broken')
    delete (globalThis as any).__mixerState
    install()
    expect(state()).toMatchObject({ mode: 'immediate', fillQuant: 'cycle' })
  })
})
