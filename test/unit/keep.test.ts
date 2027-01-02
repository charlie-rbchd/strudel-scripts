import { beforeEach, describe, expect, it } from 'vitest'
import { evaluate, evaluateWithError, install, key, state, tracks, useMixer, wait } from './helpers'

useMixer()

const g = globalThis as any
const muted = () => [...state().live.muted]
const kept = () => JSON.parse(localStorage.getItem('mixer-kept') ?? '{}')
// click a pattern in the repl. The code only plays once it is evaluated.
const view = (id: string) => sessionStorage.setItem('viewingPatternData', JSON.stringify({ id }))
// what Strudel does once the code has run
const activate = (id: string) => {
  view(id)
  sessionStorage.setItem('activePattern', id)
}
// The page is gone with everything in it but what is stored. A crash doesn't get to store anything at the end.
const crash = () => {
  const stored = { ...localStorage }
  g.mixer.hardReset()
  Object.entries(stored).forEach(([name, value]) => localStorage.setItem(name, value))
  install()
}
const code = () => {
  knob('a.x', 1)
  knob('a.y', 1)
  tracks('a', 'b')()
}

beforeEach(() => {
  activate('one')
  evaluate(code)
})

describe('after a reload', () => {
  it('starts without what is missing in the storage', () => {
    localStorage.setItem('mixer-kept', JSON.stringify({ one: { scene: 1 } }))
    crash()
    evaluate(code)
    mixer.mute('b')
    expect([muted(), state().scene, knob('a.x', 1).queryArc(0, 0)[0].value]).toEqual([['b'], 1, 1])
  })

  it('brings back mutes, solos, knobs and the active scene', () => {
    mixer.storeScene(3)
    mixer.mute('a')
    mixer.solo('b')
    mixer.set('a.x', 1.5)
    wait(500)
    crash()
    evaluate(code)
    expect(state().live).toEqual({ muted: new Set(['a']), soloed: new Set(['b']), params: { 'a.x': 1.5 } })
    expect(state().scene).toBe(3)
  })

  it.each([
    ['plays, in its first scene', true, 1, {}],
    ['is paused, and leaves the mix as it was', false, 2, { 'a.x': 1.2 }],
  ])('brings back a chain that %s', (_, isPlaying, scene, params) => {
    mixer.storeScene(1)
    mixer.set('a.x', 1.5)
    mixer.storeScene(2)
    mixer.playChain([1, { scene: 2, glide: true, cycles: 4 }])
    if (!isPlaying) mixer.recallScene(2)
    mixer.set('a.x', 1.2)
    wait(500)
    const { steps } = state()
    crash()
    evaluate(code)
    wait(100)
    expect([state().steps, !!state().chain]).toEqual([steps, isPlaying])
    expect([state().scene, state().live.params]).toEqual([scene, params])
    expect(state().place.index).toBe(isPlaying ? 0 : -1)
    activate('two')
    evaluate(code)
    expect([state().steps, state().chain]).toEqual([[], null])
  })

  it('still reverts to the scene, or to the code without one', () => {
    mixer.set('a.x', 1.5)
    wait(500)
    crash()
    evaluate(code)
    mixer.revert()
    expect(state().live.params).toEqual({})

    mixer.set('a.x', 0.5)
    mixer.storeScene(2)
    mixer.set('a.x', 1.5)
    wait(500)
    crash()
    evaluate(code)
    expect(state().live.params).toEqual({ 'a.x': 1.5 })
    mixer.revert()
    expect(state().live.params).toEqual({ 'a.x': 0.5 })
  })

  it('only keeps knobs that were moved', () => {
    mixer.set('a.x', 1.5)
    wait(500)
    expect(kept().one.live.params).toEqual({ 'a.x': 1.5 })
  })

  it('does not mute again what you unmuted by hand', () => {
    evaluate(tracks('_a', 'b'))
    expect(muted()).toEqual(['a'])
    mixer.unmute('a')
    wait(500)
    crash()
    evaluate(tracks('_a', 'b'))
    expect(muted()).toEqual([])
  })

  it('mutes a track that got its marker since', () => {
    mixer.mute('b')
    wait(500)
    crash()
    evaluate(tracks('_a', 'b'))
    expect(muted().sort()).toEqual(['a', 'b'])
  })

  it('keeps the knobs when the code has an error at first', () => {
    mixer.set('a.x', 1.5)
    wait(500)
    crash()
    evaluateWithError(code)
    evaluate(code)
    expect(state().live.params).toEqual({ 'a.x': 1.5 })
  })

  it('leaves out a scene that you hold', () => {
    mixer.mute('b')
    mixer.storeScene(2)
    mixer.unmute('b')
    mixer.mute('a')
    mixer.setMode('momentary')
    key('keydown', 'KeyQ')
    key('keydown', 'Digit2')
    expect(muted()).toEqual(['b'])
    wait(500)
    crash()
    evaluate(code)
    expect(muted()).toEqual(['a'])
  })

  it('starts as the code says when nothing was changed', () => {
    wait(500)
    expect(kept()).toEqual({})
  })

  it('stores the last changes when the page closes', () => {
    mixer.mute('a')
    window.dispatchEvent(new Event('pagehide'))
    crash()
    evaluate(code)
    expect(muted()).toEqual(['a'])
  })
})

describe('another pattern', () => {
  it('starts as its code says, and the first one is as you left it when you go back', () => {
    mixer.mute('a')
    mixer.set('a.x', 1.5)
    view('two')
    evaluate(() => {
      expect(muted()).toEqual(['a']) // still the first one until the code has run
      code()
    })
    expect(state().live).toEqual({ muted: new Set(), soloed: new Set(), params: {} })
    activate('two')
    mixer.mute('b')
    view('one')
    evaluate(code)
    expect(state().live).toEqual({ muted: new Set(['a']), soloed: new Set(), params: { 'a.x': 1.5 } })
  })

  it('applies its markers, also when the first one had them too', () => {
    evaluate(tracks('_a'))
    mixer.unmute('a')
    view('two')
    evaluate(tracks('_a'))
    expect(muted()).toEqual(['a'])
  })

  it('goes on when it is the same one with a new id', () => {
    mixer.mute('a')
    evaluate(() => {
      code()
      setTimeout(() => activate('copy')) // as Strudel does with an example that you changed
    })
    expect(state().bankId).toBe('copy')
    expect(muted()).toEqual(['a'])
    wait(500)
    expect(kept().copy.live.muted).toEqual(['a'])
  })

  it('is not mixed up with others that have no id', () => {
    view('')
    evaluate(code)
    mixer.mute('a')
    wait(500)
    expect(Object.keys(kept())).not.toContain('default')
  })

  it('is forgotten once it is deleted', () => {
    localStorage.setItem('mixer-kept', JSON.stringify({ one: {}, two: {}, gone: {} }))
    localStorage.setItem('strudel-settingsuserPatterns', JSON.stringify({ two: {} }))
    g.__mixerCleanup()
    install()
    expect(Object.keys(kept())).toEqual(['one', 'two'])
  })
})
