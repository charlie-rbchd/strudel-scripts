import { describe, expect, it } from 'vitest'
import { evaluate, install, key, overlay, press, releaseAlt, state, tracks, useMixer } from './helpers'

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

  const active = () => [state().scene, muted(), [...state().saved.muted]]

  it('restores the scene that was active too', () => {
    evaluate(tracks('a', 'b'))
    mixer.mute('a')
    mixer.storeScene(1)
    mixer.mute('b')
    mixer.storeScene(2)
    mixer.recallScene(1)
    mixer.unmute('a')
    mixer.recallScene(2)
    press('KeyR', { shiftKey: true })
    expect(active()).toEqual([1, [], ['a']]) // with what was changed by hand
    press('KeyR', { shiftKey: true })
    expect(active()).toEqual([2, ['a', 'b'], ['a', 'b']])
  })

  it('restores a scene that was never stored', () => {
    evaluate(tracks('a', 'b'))
    mixer.mute('b')
    mixer.storeScene(2)
    state().scene = 1
    state().saved = { muted: new Set(), soloed: new Set(), params: {} }
    mixer.recallScene(2)
    mixer.restore()
    expect(active()).toEqual([1, ['b'], []])
    mixer.revert()
    expect(muted()).toEqual([])
  })

  it('shows the scene that a queued restore goes to', () => {
    evaluate(tracks('a'))
    mixer.storeScene(1)
    mixer.storeScene(2)
    mixer.recallScene(1)
    press('KeyP')
    press('KeyR', { shiftKey: true })
    expect(overlay().scenes.querySelectorAll('span')[1].style.outline).toContain('dashed')
    releaseAlt()
    expect(state().scene).toBe(2)
  })
})

describe('prepared changes', () => {
  it('queues changes until alt is released', () => {
    evaluate(tracks('a', 'b'))
    press('KeyP')
    press('Digit1')
    press('Digit2')
    expect(muted()).toEqual([])
    releaseAlt()
    expect(muted()).toEqual(['a', 'b'])
  })

  it('cancels them with escape', () => {
    evaluate(tracks('a'))
    press('KeyP')
    press('Digit1')
    press('Escape')
    releaseAlt()
    expect(muted()).toEqual([])
  })

  it('saves at once, without what is queued', () => {
    evaluate(tracks('a', 'b'))
    mixer.mute('a')
    press('KeyP')
    press('Digit2')
    press('KeyS')
    expect(state().scenes[1]).toMatchObject({ muted: ['a'] })
    releaseAlt()
    expect(muted()).toEqual(['a', 'b'])
    expect(state().scenes[1]).toMatchObject({ muted: ['a'] })
  })

  it('are only for as long as alt is held', () => {
    evaluate(tracks('a', 'b'))
    press('KeyP')
    releaseAlt()
    press('Digit1')
    expect(muted()).toEqual(['a'])
  })

  it('last in momentary mode too, and end what was held', () => {
    evaluate(tracks('a', 'b', 'c'))
    mixer.setMode('momentary')
    key('keydown', 'Digit3')
    press('KeyP')
    expect(state().hold).toEqual({})
    press('Digit1')
    press('Digit2')
    expect(state().hold).toEqual({})
    releaseAlt()
    expect(muted()).toEqual(['a', 'b'])
    key('keydown', 'Digit1') // back to holding
    expect(state().hold).toEqual({ a: 'open' })
  })

  it('are dropped when the window loses focus, and land when the release of alt got lost', () => {
    evaluate(tracks('a', 'b'))
    press('KeyP')
    press('Digit1')
    window.dispatchEvent(new Event('blur'))
    expect(muted()).toEqual([])
    press('KeyP')
    press('Digit2')
    key('keydown', 'KeyX', { altKey: false })
    expect(muted()).toEqual(['b'])
  })
})

describe('preferences', () => {
  it('survive a page reload', () => {
    mixer.setMode('momentary')
    mixer.setFillQuant('step', 8)
    delete (globalThis as any).__mixerState
    install()
    expect(state()).toMatchObject({ mode: 'momentary', fillQuant: 'step', fillSteps: 8 })
  })

  it('ignore values of the wrong type, and a mode that is gone', () => {
    localStorage.setItem(
      'mixer-prefs',
      JSON.stringify({ mode: 'prepared', fillSteps: 'two', view: 'tracks', unknown: 1 }),
    )
    delete (globalThis as any).__mixerState
    install()
    expect(state()).toMatchObject({ mode: 'immediate', fillSteps: 16, view: 'tracks' })
    expect(state()).not.toHaveProperty('unknown')
  })

  it('fall back to the defaults when storage is unreadable', () => {
    localStorage.setItem('mixer-prefs', '{broken')
    delete (globalThis as any).__mixerState
    install()
    expect(state()).toMatchObject({ mode: 'immediate', fillQuant: 'cycle' })
  })
})
