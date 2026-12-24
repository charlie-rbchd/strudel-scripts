import { describe, expect, it } from 'vitest'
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
