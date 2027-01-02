import { beforeEach, describe, expect, it } from 'vitest'
import { dock, evaluate, key, press, releaseAlt, state, tracks, useMixer, wait } from './helpers'

useMixer()

const muted = () => [...state().live.muted]
const hint = () => dock().mode.querySelector('[data-r=hints] b')?.textContent

beforeEach(() => {
  evaluate(() => {
    tracks(...Array.from({ length: 12 }, (_, i) => 't' + (i + 1)))()
    knob('t1.x', 0.5, 0, 1)
    knob('t2.x', 0.5, 0, 1)
  })
  mixer.storeScene(2)
  mixer.storeScene(1)
  wait(4001)
})

it('leaves the shortcuts of the browser alone', () => {
  const pressed = ['Digit1', 'KeyC', 'KeyJ'].map((code) => key('keydown', code, { metaKey: true }))
  expect([pressed.some((e) => e.defaultPrevented), muted(), hint()]).toEqual([false, [], undefined])
  expect(key('keydown', 'Digit1').defaultPrevented).toBe(true)
})

describe('a tapped letter', () => {
  it('stays on until you let go of alt', () => {
    press('KeyX')
    press('Digit1')
    press('Digit2')
    expect([muted(), hint()]).toEqual([['t10', 't11'], 'TRACKS 10-18'])
    releaseAlt()
    press('Digit3')
    expect([muted(), hint()]).toEqual([['t10', 't11', 't3'], undefined])
  })
  it('ends when you press it again, or hold it', () => {
    press('KeyX')
    press('KeyX')
    press('Digit1')
    expect(muted()).toEqual(['t1'])
    press('KeyX')
    key('keydown', 'KeyX')
    press('Digit1')
    key('keyup', 'KeyX')
    press('Digit2')
    expect(muted()).toEqual(['t1', 't10', 't2'])
  })
  it('only lasts while it is down when you use it then, or hold it for longer', () => {
    key('keydown', 'KeyX')
    press('Digit1')
    key('keyup', 'KeyX')
    press('Digit1')
    key('keydown', 'KeyX')
    wait(500)
    key('keyup', 'KeyX')
    press('Digit2')
    expect(muted()).toEqual(['t10', 't1', 't2'])
  })
  it('gives way to another one, but not to a fill', () => {
    press('KeyX')
    press('KeyF')
    expect(hint()).toBe('TRACKS 10-18')
    press('KeyQ')
    expect(hint()).toBe('RECALL')
    press('Digit2')
    expect([state().scene, muted()]).toEqual([2, []])
    press('KeyQ')
    expect(hint()).toBe(undefined)
  })
  it('makes a chain, which counts when you leave it', () => {
    press('KeyN')
    press('Digit1')
    press('Digit2')
    expect(state().steps).toEqual([])
    press('KeyQ')
    expect(state().steps.map(({ scene }) => scene)).toEqual([1, 2])
    press('KeyN')
    press('Digit1')
    releaseAlt()
    expect(state().steps.map(({ scene }) => scene)).toEqual([1, 2, 1])
  })
  it('turns all knobs, which jump back in momentary mode when it ends', () => {
    const x = () => ['t1.x', 't2.x'].map((name) => state().pressed[name] ?? state().live.params[name] ?? 0.5)
    mixer.setMode('momentary')
    press('KeyA')
    press('Equal')
    expect(x()).toEqual([0.52, 0.52])
    press('KeyA')
    expect(x()).toEqual([0.5, 0.5])
  })
  it('keeps the accent that it starts on a Mac out of the editor', () => {
    const editor = document.body.appendChild(document.createElement('input'))
    editor.focus()
    press('KeyN', { key: 'Dead' })
    expect(document.activeElement).toBe(document.body)
    press('KeyQ') // the accent comes with the next key
    expect(document.activeElement).toBe(document.body)
    press('Digit2')
    releaseAlt()
    expect(document.activeElement).toBe(editor)
  })
  it('ends with what you type without alt, and when the window loses the focus', () => {
    press('KeyX')
    key('keydown', 'KeyS', { altKey: false })
    press('Digit1')
    press('KeyX')
    window.dispatchEvent(new Event('blur'))
    press('Digit2')
    expect(muted()).toEqual(['t1', 't2'])
  })
})
