import { describe, expect, it } from 'vitest'
import { evaluate, install, key, dock, press, releaseAlt, state, tracks, useMixer } from './helpers'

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
    expect(dock().scenes.querySelectorAll('span')[1].style.outline).toContain('dashed')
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

describe('from the console', () => {
  it('prepares a scene, a revert or a restore, and applies it', () => {
    evaluate(tracks('a', 'b'))
    mixer.storeScene(1)
    mixer.mute('a')
    mixer.storeScene(2)
    mixer.mute('b')
    const steps: [() => void, string[]][] = [
      [() => mixer.prepareRevert(), ['a']],
      [() => mixer.prepareRestore(), ['a', 'b']],
      [() => mixer.prepareScene(1), []],
    ]
    for (const [prepare, after] of steps) {
      const before = muted()
      prepare()
      expect(muted()).toEqual(before)
      mixer.commit()
      expect(muted()).toEqual(after)
    }
  })
  it('applies a morph that was prepared too, which starts', () => {
    const scheduler = { started: true, cps: 1, latency: 0.1, lastEnd: 2, now: () => 1.5, getTime: () => 0 }
    globalThis.strudelMirror = { repl: { state: { pending: false }, scheduler } } as any
    evaluate(tracks('a'))
    mixer.storeScene(2)
    press('KeyP')
    key('keydown', 'KeyW')
    press('Digit2')
    expect(state().morph).toBe(null)
    mixer.commit()
    expect(state().morph?.scene).toBe(2)
  })
})

describe('preferences', () => {
  it.each([
    ['the mode', () => mixer.setMode('momentary'), { mode: 'momentary' }],
    ['the fill grid', () => mixer.setFillQuant('step', 8), { fillQuant: 'step', fillSteps: 8 }],
    ['the launch quantization', () => mixer.setLaunchQuant(4), { launchQuant: 4 }],
    ['the length of a morph', () => mixer.setMorphLen(16), { morphLen: 16 }],
    ['the view', () => mixer.setView('tracks'), { view: 'tracks' }],
  ])('survive a page reload: %s', (_, set, kept) => {
    set()
    delete (globalThis as any).__mixerState
    install()
    expect(state()).toMatchObject(kept)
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
