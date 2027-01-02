import { beforeEach, describe, expect, it, vi } from 'vitest'
import { evaluate, install, key, dock, press, releaseAlt, state, tracks, useMixer } from './helpers'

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
    expect(dock().mode.textContent).toContain('all scenes cleared alt+z undo')
    mixer.undoClear()
    expect(Object.keys(state().scenes)).toEqual(['1', '2'])
    expect(dock().mode.textContent).toContain('scenes are as before')
  })

  it('undoes storing over one, and goes back to the scene before it', () => {
    evaluate(tracks('a', 'b'))
    mixer.mute('a')
    mixer.storeScene(2)
    mixer.unmute('a')
    mixer.storeScene(1)
    mixer.mute('b')
    mixer.storeScene(2) // that should have been 3
    expect(dock().mode.textContent).toContain('scene 2 replaced alt+z undo')
    press('KeyZ')
    expect(state().scenes[2].muted).toEqual(['a'])
    expect(stored().default[2].muted).toEqual(['a'])
    expect(state().scene).toBe(1)
    expect(muted()).toEqual(['b']) // what you hear stays
    mixer.revert()
    expect(muted()).toEqual([])
  })

  it('undoes a save, also after going to another scene', () => {
    evaluate(tracks('a'))
    mixer.storeScene(2)
    mixer.storeScene(1)
    mixer.mute('a')
    press('KeyS')
    mixer.recallScene(2)
    press('KeyZ')
    expect(state().scenes[1].muted).toEqual([])
    expect(state().scene).toBe(2)
  })

  it('ends a clear that was started', () => {
    evaluate(tracks('a'))
    mixer.storeScene(1)
    mixer.storeScene(2)
    mixer.clearScene(1)
    key('keydown', 'KeyQ')
    press('Delete')
    press('KeyZ')
    press('Digit2')
    key('keyup', 'KeyQ')
    expect(Object.keys(state().scenes)).toEqual(['1', '2'])
  })

  it('keeps the undo when a save changes nothing', () => {
    evaluate(tracks('a'))
    mixer.storeScene(1)
    mixer.storeScene(2)
    mixer.clearScene(1)
    press('KeyS')
    press('KeyZ')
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

  it('end when you open another pattern', () => {
    key('keydown', 'Digit2')
    sessionStorage.setItem('activePattern', 'two')
    evaluate(code)
    expect([state().held, muted(), x()]).toEqual([null, [], undefined])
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

  it('are there after a reload, before you evaluate', () => {
    evaluate(tracks('a', 'b'))
    mixer.mute('a')
    mixer.storeScene(1)
    mixer.mute('b')
    Reflect.deleteProperty(globalThis, '__mixerState')
    install()
    expect(Object.keys(state().scenes)).toEqual(['1'])
    evaluate(tracks('a', 'b')) // not saved yet, so there is nothing else to bring back
    mixer.revert()
    expect(muted()).toEqual(['a'])
  })

  it('are removed once their pattern is deleted', () => {
    localStorage.setItem('mixer-scenes', JSON.stringify({ default: {}, kept: {}, gone: {} }))
    localStorage.setItem('strudel-settingsuserPatterns', JSON.stringify({ kept: {} }))
    install()
    expect(Object.keys(stored())).toEqual(['default', 'kept'])
  })
})

describe('files', () => {
  const file = (scenes: unknown, more = {}) =>
    JSON.stringify({ kind: 'strudel-scripts scenes', version: 1, scenes, ...more })
  const scene = { muted: ['a'], soloed: [], params: { 'a.x': 2 } }
  const line = () => dock().mode.textContent!
  // choose a file when asked to
  async function importing(text: string) {
    vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(function (this: HTMLInputElement) {
      Object.defineProperty(this, 'files', { value: [{ text: async () => text }] })
      this.onchange!(new Event('change'))
    })
    key('keydown', 'KeyQ')
    press('KeyI')
    key('keyup', 'KeyQ')
    await vi.advanceTimersByTimeAsync(0)
  }

  it('bring back what was exported', async () => {
    let exported: Blob | undefined
    Object.assign(URL, { createObjectURL: (blob: Blob) => ((exported = blob), 'blob:x'), revokeObjectURL: () => {} })
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    evaluate(() => {
      knob('a.x', 1)
      tracks('a', 'b')()
    })
    key('keydown', 'KeyQ')
    press('KeyE')
    expect(line()).toContain('no scenes to export')
    mixer.solo('b')
    mixer.set('a.x', 2)
    mixer.storeScene(3)
    mixer.playChain([{ scene: 3, glide: true, cycles: 16 }])
    mixer.pauseChain()
    press('KeyE')
    expect(line()).toContain('scenes exported')
    expect(click).toHaveBeenCalledOnce()
    expect((click.mock.contexts[0] as HTMLAnchorElement).download).toMatch(/^scenes-\d{4}-\d\d-\d\d\.json$/)
    const { scenes, steps } = state()
    mixer.clearScenes()
    state().steps = []
    const text = await new Promise<string>((resolve) => {
      const reader = new FileReader()
      reader.onload = () => resolve(reader.result as string)
      reader.readAsText(exported!)
      vi.advanceTimersByTime(10)
    })
    await importing(text)
    expect(state().scenes).toEqual(scenes)
    expect(state().steps).toEqual(steps)
    expect(steps).toHaveLength(1)
    expect(stored().default).toEqual(JSON.parse(JSON.stringify(scenes)))
    expect(state().mode).toBe('immediate')
    expect(line()).toContain('1 scene and a chain imported alt+z undo')
  })

  it('replace the scenes there are, and can be undone', async () => {
    evaluate(tracks('a'))
    mixer.storeScene(1)
    mixer.storeScene(2)
    mixer.recallScene(1)
    mixer.playChain([1, 2])
    await importing(file({ 1: scene, 4: scene })) // from before there were chains
    expect([state().steps, state().chain]).toEqual([[], null])
    expect(Object.keys(state().scenes)).toEqual(['1', '4'])
    expect(muted()).toEqual([]) // what you hear stays
    expect([...state().saved.muted]).toEqual(['a'])
    press('KeyZ')
    expect(Object.keys(state().scenes)).toEqual(['1', '2'])
    expect([state().steps.map((step) => step.scene), state().chain]).toEqual([[1, 2], null])
    expect([...state().saved.muted]).toEqual([])
  })

  it('may have names that the code does not have', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    evaluate(tracks('a'))
    await importing(file({ 1: { ...scene, soloed: ['<img>'] } }))
    expect(line()).toContain('2 names not in the code')
    expect(line()).not.toContain('<img>')
    expect(warn.mock.lastCall![1]).toEqual({ tracks: ['<img>'], knobs: ['a.x'] })
  })

  it.each([
    ['something else', 'not a file with scenes'],
    ['{"a": 1}', 'not a file with scenes'],
    [file({ 1: scene }, { version: 2 }), 'made by a newer version'],
    [file({ 12: scene }), 'damaged'],
    [file({ 1: scene, 2: { ...scene, muted: 'a' } }), 'damaged'],
    [file({ 1: { ...scene, params: { x: '2' } } }), 'damaged'],
    [file({}), 'empty'],
    [file({ 1: scene }, { chain: 'x' }), 'damaged'],
    [file({ 1: scene }, { chain: [{ scene: 1, glide: true, cycles: 0 }] }), 'damaged'],
    [file({ 1: scene }, { chain: [{ scene: '<img>', glide: true, cycles: 8 }] }), 'damaged'],
    [file({ 1: scene }, { chain: Array(9).fill({ scene: 1, glide: true, cycles: 8 }) }), 'damaged'],
  ])('are refused as a whole when something is wrong: %s', async (text, why) => {
    evaluate(tracks('a'))
    mixer.storeScene(2)
    await importing(text)
    expect(line()).toContain('import failed: ' + why)
    expect(Object.keys(state().scenes)).toEqual(['2'])
  })
})
