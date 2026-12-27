import { beforeEach, describe, expect, it } from 'vitest'
import { evaluate, install, key, press, releaseAlt, state, tracks, useMixer } from './helpers'

useMixer()

const muted = () => [...state().live.muted]
const stored = () => JSON.parse(localStorage.getItem('mixer-scenes') ?? '{}')

describe('scenes', () => {
  it('stores and recalls mutes, solos and knobs', () => {
    evaluate(() => {
      knob('a.x', 1)
      tracks('a', 'b')()
    })
    mixer.mute('a')
    mixer.solo('b')
    mixer.set('a.x', 2)
    mixer.storeScene(2)
    mixer.unmuteAll()
    mixer.unsoloAll()
    mixer.set('a.x', 0)
    mixer.storeScene(1)
    mixer.recallScene(2)
    expect(state().live).toEqual({ muted: new Set(['a']), soloed: new Set(['b']), params: { 'a.x': 2 } })
    expect(state().scene).toBe(2)
  })

  it('does nothing for an empty slot', () => {
    evaluate(tracks('a'))
    mixer.mute('a')
    mixer.recallScene(5)
    expect(muted()).toEqual(['a'])
    expect(state().scene).toBe(1)
  })

  it('recalls a scene again after it was changed live', () => {
    evaluate(tracks('a'))
    mixer.storeScene(1)
    mixer.recallScene(1)
    mixer.mute('a')
    mixer.recallScene(1)
    expect(muted()).toEqual([])
  })

  it('makes the recalled scene the one to revert to', () => {
    evaluate(tracks('a', 'b'))
    mixer.mute('a')
    mixer.storeScene(1)
    mixer.recallScene(1)
    mixer.mute('b')
    mixer.revert()
    expect(muted()).toEqual(['a'])
  })

  it('undoes one clear', () => {
    mixer.storeScene(1)
    mixer.storeScene(2)
    mixer.clearScene(2)
    expect(Object.keys(stored().default)).toEqual(['1'])
    mixer.undoClear()
    expect(Object.keys(stored().default)).toEqual(['1', '2'])
    mixer.clearScenes()
    expect(stored().default).toEqual({})
    mixer.undoClear()
    expect(Object.keys(state().scenes)).toEqual(['1', '2'])
  })

  it('works from the keyboard: Q then a digit', () => {
    evaluate(tracks('a'))
    mixer.mute('a')
    key('keydown', 'KeyQ')
    press('Digit3', { shiftKey: true }) // store
    mixer.unmute('a')
    press('Digit3') // recall
    expect(muted()).toEqual(['a'])
    press('Delete')
    press('Digit3') // clear
    expect(state().scenes).toEqual({})
    releaseAlt()
  })
})

describe('in momentary mode', () => {
  const x = () => state().live.params['a.x']
  const code = () => {
    knob('a.x', 1)
    tracks('a', 'b')()
  }
  // scene 1 as it starts, 2 with a muted and x at 2, 3 with b muted and x at 3
  beforeEach(() => {
    evaluate(code)
    mixer.storeScene(1)
    for (const [n, track] of [
      [2, 'a'],
      [3, 'b'],
    ] as const) {
      mixer.mute(track)
      mixer.set('a.x', n)
      mixer.storeScene(n)
      mixer.recallScene(1)
    }
    mixer.set('a.x', 1.5)
    mixer.setMode('momentary')
    key('keydown', 'KeyQ')
  })

  it('last while the key is down', () => {
    key('keydown', 'Digit2')
    expect([muted(), x()]).toEqual([['a'], 2])
    expect(state().scene).toBe(1)
    key('keyup', 'Digit2')
    expect([muted(), x()]).toEqual([[], 1.5])
  })

  it('go by the latest key that is still down', () => {
    key('keydown', 'Digit2')
    key('keydown', 'Digit3')
    expect(muted()).toEqual(['b'])
    key('keyup', 'Digit3')
    expect(muted()).toEqual(['a'])
    key('keydown', 'Digit3')
    key('keyup', 'Digit2')
    expect(muted()).toEqual(['b'])
    key('keyup', 'Digit3')
    expect([muted(), x()]).toEqual([[], 1.5])
  })

  it.each([
    ['alt is let go', releaseAlt],
    ['the window loses focus', () => window.dispatchEvent(new Event('blur'))],
    ['the mode changes', () => mixer.setMode('immediate')],
    ['the prebake is evaluated again', install],
  ])('end when %s', (_, end) => {
    key('keydown', 'Digit2')
    key('keydown', 'Digit3')
    end()
    expect([muted(), x()]).toEqual([[], 1.5])
    key('keyup', 'Digit3')
    key('keyup', 'Digit2')
    expect([muted(), x()]).toEqual([[], 1.5])
  })

  it('take what you change in the meantime with them', () => {
    key('keydown', 'Digit2')
    mixer.set('a.x', 0)
    mixer.mute('b')
    key('keyup', 'Digit2')
    expect([muted(), x()]).toEqual([[], 1.5])
    key('keydown', 'Digit2') // nor did the scene change
    expect([muted(), x()]).toEqual([['a'], 2])
  })

  it('leave what the code changes', () => {
    key('keydown', 'Digit2')
    evaluate(tracks('a', '_b'))
    key('keyup', 'Digit2')
    expect(muted()).toEqual(['b'])
    expect(x()).toBeUndefined() // that knob is gone
  })

  it('are not what gets saved', () => {
    key('keydown', 'Digit2')
    mixer.save()
    expect(state().scenes[1]).toMatchObject({ muted: [], params: { 'a.x': 1.5 } })
  })

  it('give way to a revert', () => {
    key('keydown', 'Digit2')
    press('KeyR')
    key('keyup', 'Digit2')
    expect([muted(), x()]).toEqual([[], undefined])
    press('KeyR', { shiftKey: true })
    expect(x()).toBe(1.5)
  })

  it('do nothing for an empty slot', () => {
    key('keydown', 'Digit5')
    expect(state().held).toBeNull()
    key('keyup', 'Digit5')
    expect(x()).toBe(1.5)
  })
})

describe('banks', () => {
  it('belong to the active pattern', () => {
    sessionStorage.setItem('activePattern', 'one')
    evaluate(tracks('a'))
    mixer.mute('a')
    mixer.storeScene(1)
    sessionStorage.setItem('activePattern', 'two')
    evaluate(tracks('a'))
    expect(state().scenes).toEqual({})
    sessionStorage.setItem('activePattern', 'one')
    evaluate(tracks('a'))
    expect(state().scenes[1].muted).toEqual(['a'])
    expect([...state().saved.muted]).toEqual(['a'])
  })

  it('are removed once their pattern is deleted', () => {
    localStorage.setItem('mixer-scenes', JSON.stringify({ default: {}, kept: {}, gone: {} }))
    localStorage.setItem('strudel-settingsuserPatterns', JSON.stringify({ kept: {} }))
    install()
    expect(Object.keys(stored())).toEqual(['default', 'kept'])
  })
})
