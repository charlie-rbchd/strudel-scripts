import { describe, expect, it, vi } from 'vitest'
import { createKnobs } from '../../src/mixer/knobs'
import { createMixStore } from '../../src/mixer/mix-store'
import { createMixes } from '../../src/mixer/mixes'
import type { Quantize } from '../../src/mixer/quantize'
import {
  dock,
  evaluate,
  evaluateWithError,
  install,
  key,
  press,
  startEvaluation,
  state,
  tracks,
  useMixer,
  wait,
} from './helpers'

useMixer()

const read = (pattern: any) => pattern.queryArc(0, 1)[0].value
const evaluation = {
  onStart: () => 0,
  onReady: () => 0,
  onSettled: () => 0,
  onFailed: () => 0,
  hookP: () => {},
  hookPlaying: () => {},
}
const knobs = () => {
  const M = state()
  const quantize = { mixAt: () => M.live } as unknown as Quantize
  const store = createMixStore({ M, mixes: createMixes() })
  return createKnobs({ M, mixer: { ...mixer }, store, evaluation, quantize, liveKnobs: { mark: (pat) => pat } })
}

describe('knob', () => {
  it('returns a signal that follows the knob', () => {
    const signal = knob('x', 0.5, 0, 1)
    expect(read(signal)).toBe(0.5)
    mixer.set('x', 0.8)
    expect(read(signal)).toBe(0.8)
  })

  it('defaults to a range from 0 to twice the default', () => {
    knob('x', 3)
    knob('zero', 0)
    expect(state().knobs).toMatchObject({ x: { min: 0, max: 6, curve: 'lin' }, zero: { min: 0, max: 1 } })
  })

  it('falls back to linear for a log curve that reaches 0', () => {
    vi.mocked(console.warn).mockImplementation(() => {})
    knob('x', 1, 0, 10, 'log')
    expect(state().knobs.x.curve).toBe('lin')
    expect(console.warn).toHaveBeenCalledOnce()
  })

  it('takes its name and curve in double quotes too, which Strudel makes patterns of', () => {
    evaluate(() => {
      const [x, y, log] = ['x', 'y', 'log'].map(reify)
      knob(x, 500, 100, 5000, log)
      knobLink(x, 1, 2, log, y)
    })
    expect(state().knobs).toEqual({ x: { def: 500, min: 100, max: 5000, curve: 'log' } })
    expect(state().links).toEqual([{ leader: 'x', label: 'y', min: 1, max: 2, curve: 'log' }])
  })

  it('survives quick evaluations in a row', () => {
    evaluate(() => void knob('x', 1))
    startEvaluation(() => void knob('x', 1))
    wait(60)
    startEvaluation(() => {}) // slow code: the knob is not declared yet
    wait(60)
    expect(state().knobs).toHaveProperty('x')
  })

  it('is forgotten once the code no longer declares it', () => {
    evaluate(() => void knob('x', 1))
    mixer.set('x', 2)
    evaluate(tracks('a'))
    expect(state().knobs).toEqual({})
    expect(state().live.params).toEqual({})
  })
})

describe('code with an error', () => {
  const declare = () => {
    knob('x', 1, 0, 10)
    knob('y', 1)
    knobLink('x', 100, 200)
    tracks('a', 'b')()
  }

  it('keeps the knobs, their values, and the tracks', () => {
    evaluate(declare)
    mixer.set('x', 2)
    mixer.set('y', 0.5)
    const before = JSON.stringify([state().knobs, state().links, state().tracks])
    evaluateWithError(() => {}) // a syntax error: nothing has run
    evaluateWithError(() => {
      knob('x', 1, 0, 3)
      knob('new', 1)
      tracks('a', 'c')()
    })
    expect(JSON.stringify([state().knobs, state().links, state().tracks])).toBe(before)
    expect(state().live.params).toEqual({ x: 2, y: 0.5 })
  })

  it('still forgets what is gone once the error is fixed', () => {
    evaluate(declare)
    mixer.set('y', 0.5)
    evaluateWithError(() => {})
    evaluate(() => {
      knob('x', 1)
      tracks('a')()
    })
    expect(Object.keys(state().knobs)).toEqual(['x'])
    expect(state().live.params).toEqual({})
    expect(state().tracks).toEqual(['a'])
  })

  it('is not mistaken for slow code', () => {
    evaluate(declare)
    mixer.set('y', 0.5)
    const repl: { pending: boolean; evalError?: Error } = { pending: true, evalError: new Error('the one before') }
    globalThis.strudelMirror = { repl: { state: repl } }
    evaluate(() => void knob('x', 1))
    wait(1000)
    expect(state().live.params).toEqual({ y: 0.5 }) // y may still be declared
    Object.assign(repl, { pending: false, evalError: undefined })
    wait(100)
    delete (globalThis as any).strudelMirror
    expect(Object.keys(state().knobs)).toEqual(['x'])
  })
})

describe('curves', () => {
  it.each([
    ['lin', 0, 10, 5],
    ['log', 100, 10000, 1000],
  ] as const)('%s: the middle of %d..%d is %d', (curve, min, max, middle) => {
    knob('x', middle, min, max, curve)
    expect(knobs().fromPos('x', 0.5)).toBeCloseTo(middle)
    expect(knobs().toPos('x', middle)).toBeCloseTo(0.5)
  })

  it('nudges stay in range', () => {
    knob('x', 5, 0, 10)
    mixer.nudgePos('x', 0.1)
    expect(state().live.params.x).toBeCloseTo(6)
    mixer.nudge('x', 100)
    expect(state().live.params.x).toBe(10)
    mixer.nudgePos('x', -5)
    expect(state().live.params.x).toBe(0)
  })
})

describe('steps', () => {
  it('are taken by the dial and the keyboard', () => {
    knob('x', 0, -12, 12, 1)
    expect(knobs().fromPos('x', 0.52)).toBe(0)
    expect(knobs().fromPos('x', 0.53)).toBe(1)
    mixer.nudgePos('x', 0.002) // less than a step
    expect(state().live.params.x).toBe(1)
    mixer.nudgePos('x', -0.002)
    mixer.nudgePos('x', -0.002)
    expect(state().live.params.x).toBe(-1)
    mixer.nudgePos('x', -0.25)
    expect(state().live.params.x).toBe(-7)
    mixer.nudgePos('x', -1)
    mixer.nudgePos('x', -0.002)
    expect(state().live.params.x).toBe(-12)
  })

  it('start at the minimum, and end at the maximum', () => {
    knob('x', 0.5, 0, 1, 0.3)
    expect([0, 0.4, 0.9, 1].map((p) => knobs().fromPos('x', p))).toEqual([
      0, 0.3, 0.8999999999999999, 0.8999999999999999,
    ])
  })

  it('leave other curves alone', () => {
    knob('x', 100, 10, 1000, 'log')
    expect(state().knobs.x).toEqual({ def: 100, min: 10, max: 1000, curve: 'log' })
  })
})

describe('knobLink', () => {
  it('maps the leader onto its own range, also reversed', () => {
    knob('x', 0, 0, 1)
    const up = knobLink('x', 100, 200)
    const inverted = knobLink('x', 1, 0)
    mixer.set('x', 0.25)
    expect(read(up)).toBe(125)
    expect(read(inverted)).toBe(0.75)
  })

  it('is called after its leader, with a number, unless you give it a name', () => {
    evaluate(() => {
      knob('x', 0, 0, 1)
      knob('y', 0, 0, 1)
      knobLink('x', 0, 1)
      knobLink('y', 0, 1)
      knobLink('x', 0, 1)
      knobLink('x', 0, 1, 'lin', 'size')
    })
    expect(state().links.map(({ label }) => label)).toEqual(['x.1', 'y.1', 'x.2', 'size'])
  })

  it('stays at its minimum without a leader', () => {
    expect(read(knobLink('missing', 3, 9))).toBe(3)
  })
})

describe('order and selection', () => {
  const declare = () => {
    evaluate(() => {
      knob('volume', 1)
      knob('other.x', 1)
      knob('b.x', 1)
      knob('a.x', 1)
      tracks('a', 'b')()
    })
  }

  it('follows the tracks, then other groups, then global', () => {
    declare()
    expect(knobs().order()).toEqual(['a.x', 'b.x', 'other.x', 'volume'])
  })

  it('selects with the brackets, wrapping around', () => {
    declare()
    press('BracketRight')
    expect(state().selected).toBe('b.x')
    press('BracketLeft')
    press('BracketLeft')
    expect(state().selected).toBe('volume')
  })

  it('goes on to the next knobs while a bracket is held', () => {
    declare()
    key('keydown', 'BracketRight')
    key('keydown', 'BracketRight', { repeat: true })
    key('keydown', 'BracketRight', { repeat: true })
    expect(state().selected).toBe('volume')
  })

  it('selects by the number that you gave a knob, whatever the code does', () => {
    const dials = () => [...dock().knobs.querySelectorAll('[data-r=label]')].map((el) => el.textContent)
    const pressK = (code: string, shiftKey = false) => {
      key('keydown', 'KeyK')
      press(code, { shiftKey })
      key('keyup', 'KeyK')
    }
    declare()
    expect(dials()).toEqual(['x', 'x', 'x', 'volume'])
    pressK('Digit2')
    expect(state().selected).toBeNull() // no knob has it yet
    press('BracketRight')
    pressK('Digit2', true)
    expect(dials()).toEqual(['x', '2 x', 'x', 'volume'])
    press('BracketRight')
    evaluate(() => {
      knob('a.new', 1)
      knob('b.x', 1)
      tracks('a', 'b')()
    })
    expect(dials()).toEqual(['new', '2 x'])
    pressK('Digit2')
    expect(state().selected).toBe('b.x')

    pressK('Digit5', true) // moves
    expect(dials()).toEqual(['new', '5 x'])
    press('BracketLeft')
    pressK('Digit5', true) // replaces
    expect(dials()).toEqual(['5 new', 'x'])
    pressK('Digit5', true) // stays
    expect(dials()).toEqual(['5 new', 'x'])
  })

  it('keeps the numbers for each pattern until that is deleted', () => {
    const numbers = () => [...dock().knobs.querySelectorAll('[data-r=label]')].map((el) => parseInt(el.textContent!))
    const reload = () => {
      Reflect.deleteProperty(globalThis, '__mixerState')
      install()
      declare()
    }
    sessionStorage.setItem('activePattern', 'one')
    declare()
    mixer.assignKnob(4)
    reload()
    expect(numbers()[0]).toBe(4)
    sessionStorage.setItem('activePattern', 'two')
    localStorage.setItem('strudel-settingsuserPatterns', JSON.stringify({ two: {} }))
    reload()
    expect([numbers()[0], localStorage.getItem('mixer-knob-keys')]).toEqual([NaN, '{}'])
  })

  it('clears a number with delete, and all of them with a second one', () => {
    const labels = () => [...dock().knobs.querySelectorAll('[data-r=label]')].map((el) => el.textContent)
    declare()
    mixer.assignKnob(1)
    mixer.selectKnob(1)
    mixer.assignKnob(2)
    mixer.selectKnob(1)
    mixer.assignKnob(3)
    key('keydown', 'KeyK')
    press('Delete')
    expect(dock().mode.textContent).toContain('CLEAR 1-9 one ⌫ all numbers')
    press('Digit2')
    expect(labels()).toEqual(['1 x', 'x', '3 x', 'volume'])
    press('Digit1') // it only clears one
    expect(state().selected).toBe('a.x')
    press('Backspace')
    press('Backspace')
    expect(labels()).toEqual(['x', 'x', 'x', 'volume'])
    expect(Object.keys(state().scenes)).toEqual([])
  })

  it('snaps the selected knob back with backspace', () => {
    declare()
    mixer.set('a.x', 1.5)
    press('Backspace')
    expect(state().live.params['a.x']).toBe(1)
  })
})
