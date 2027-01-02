import { describe, expect, it } from 'vitest'
import { evaluate, key, press, releaseAlt, state, tracks, useMixer } from './helpers'

useMixer()

const live = () => ({ muted: [...state().live.muted], soloed: [...state().live.soloed] })

describe('mute and solo', () => {
  it('addresses tracks by number or key', () => {
    evaluate(tracks('a', 'b', 'c'))
    mixer.mute(1)
    mixer.mute('c')
    expect(live().muted).toEqual(['a', 'c'])
    mixer.unmute(1)
    mixer.toggleMute('c')
    mixer.toggleMute('b')
    expect(live().muted).toEqual(['b'])
  })

  it('solos them the same way', () => {
    evaluate(tracks('a', 'b'))
    mixer.solo(1)
    mixer.toggleSolo('b')
    mixer.toggleSolo(1)
    expect(live().soloed).toEqual(['b'])
    mixer.unsoloAll()
    expect(live().soloed).toEqual([])
  })

  it('ignores a number without a track', () => {
    evaluate(tracks('a'))
    mixer.mute(5)
    expect(live().muted).toEqual([])
  })

  it('mutes and unmutes everything, dropping solos', () => {
    evaluate(tracks('a', 'b'))
    mixer.solo('a')
    mixer.muteAll()
    expect(live()).toEqual({ muted: ['a', 'b'], soloed: [] })
    mixer.unmuteAll()
    expect(live().muted).toEqual([])
  })

  it('works from the keyboard', () => {
    evaluate(tracks(...Array.from({ length: 11 }, (_, i) => 't' + (i + 1))))
    press('Digit2')
    press('Digit3', { shiftKey: true })
    expect(live()).toEqual({ muted: ['t2'], soloed: ['t3'] })
    press('Digit0')
    press('Digit0', { shiftKey: true })
    expect(live()).toEqual({ muted: [], soloed: [] })
    key('keydown', 'KeyX') // X, then a digit: tracks 10-18
    press('Digit2')
    key('keyup', 'KeyX')
    expect(live().muted).toEqual(['t11'])
    press('Period')
    expect(live().muted).toHaveLength(11)
  })
})

describe('momentary mode', () => {
  const hold = () => ({ ...state().hold })

  it('mutes only while the key is down', () => {
    evaluate(tracks('a', 'b'))
    mixer.setMode('momentary')
    key('keydown', 'Digit1')
    expect(hold()).toEqual({ a: 'mute' })
    key('keyup', 'Digit1')
    expect(hold()).toEqual({})
    expect(live().muted).toEqual([])
  })

  it('lets the first key of a chord choose the direction', () => {
    evaluate(tracks('a', 'b'))
    mixer.mute('a')
    mixer.setMode('momentary')
    key('keydown', 'Digit1') // a is muted: the chord opens
    key('keydown', 'Digit2')
    expect(hold()).toEqual({ a: 'open', b: 'open' })
    releaseAlt()
    expect(hold()).toEqual({})
  })

  it('mutes everything while that key is down', () => {
    evaluate(tracks('a', 'b'))
    mixer.setMode('momentary')
    key('keydown', 'Period')
    expect(hold()).toEqual({ a: 'mute', b: 'mute' })
    key('keyup', 'Period')
    expect(hold()).toEqual({})
  })

  it.each([
    ['the window loses focus', () => window.dispatchEvent(new Event('blur'))],
    ['the mode changes', () => press('Tab')],
  ])('lets go of everything when %s, also of buttons', (_, end) => {
    evaluate(() => {
      tracks('a')()
      knob('x', 0, 0, 1, 1)
    })
    mixer.setMode('momentary')
    key('keydown', 'Digit1')
    key('keydown', 'Equal') // the button
    expect([hold(), state().pressed]).toEqual([{ a: 'mute' }, { x: 1 }])
    end()
    expect([hold(), state().pressed]).toEqual([{}, {}])
  })

  it('only lets go of a button with the key that holds it', () => {
    evaluate(() => {
      tracks('a')()
      knob('x', 0, 0, 1, 1)
    })
    mixer.assignKnob(1)
    mixer.setMode('momentary')
    key('keydown', 'KeyK')
    press('Digit1')
    key('keyup', 'KeyK')
    key('keydown', 'Equal')
    press('Digit1') // mutes the track this time
    expect(state().pressed).toEqual({ x: 1 })
    key('keyup', 'Equal')
    expect(state().pressed).toEqual({})
  })
})
