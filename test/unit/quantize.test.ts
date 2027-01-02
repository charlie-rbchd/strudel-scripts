import { extend } from '../../src/shared/extensions'
import { note } from '@strudel/core'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  evaluate,
  install,
  isOpen,
  key,
  orbitNodes,
  dock,
  play,
  press,
  releaseAlt,
  state,
  SYNC,
  tracks,
  useMixer,
  values,
  wait,
} from './helpers'

useMixer()

// Strudel's scheduler, playing half a cycle per second. It has asked for the events up to lastEnd.
const scheduler = {
  started: true,
  cps: 0.5,
  latency: 0.1,
  lastEnd: 0,
  clock: { duration: 0.05 },
  now: () => 0,
  getTime: () => 0,
}
const reach = (cycle: number) => {
  scheduler.lastEnd = cycle
  wait(SYNC)
}

beforeEach(() => {
  Object.assign(scheduler, { started: true, lastEnd: 1.2, now: () => scheduler.lastEnd })
  globalThis.strudelMirror = { repl: { state: { pending: false }, scheduler } }
})
afterEach(() => {
  delete (globalThis as any).strudelMirror
})

const muted = () => [...state().live.muted]

it('gives what follows the sound the knobs that are heard, also just before a change', () => {
  let filter!: Pattern
  evaluate(() => {
    tracks('a')()
    filter = knob('x', 100, 0, 1000)
  })
  const heard = (cycle: number) => filter.queryArc(cycle, cycle + 0.001, { heard: true })[0].value
  mixer.set('x', 500)
  mixer.storeScene(2)
  mixer.set('x', 100)
  mixer.setLaunchQuant(4)
  key('keydown', 'KeyQ')
  press('Digit2')
  key('keyup', 'KeyQ')
  expect(heard(5)).toBe(100)
  scheduler.now = () => 3.9
  reach(4.1) // planned, but not heard yet
  expect(state().live.params.x).toBe(500)
  expect([heard(3.95), heard(4)]).toEqual([100, 500])
  scheduler.now = () => 4.2
  wait(SYNC)
  expect(heard(1)).toBe(500) // as after starting again
})

describe('immediate mode', () => {
  it('applies changes at once while quantize is off', () => {
    evaluate(tracks('a'))
    press('Digit1')
    expect(muted()).toEqual(['a'])
  })

  it('waits for a multiple of the cycles', () => {
    evaluate(tracks('a', 'b'))
    mixer.setLaunchQuant(4)
    press('Digit1')
    reach(3)
    press('Digit2')
    releaseAlt()
    reach(4) // everything before cycle 4 is decided, cycle 4 itself isn't
    expect(muted()).toEqual([])
    reach(4.1)
    expect(muted()).toEqual(['a', 'b'])
  })

  it('takes the next boundary once the scheduler is past this one', () => {
    evaluate(tracks('a'))
    mixer.setLaunchQuant(1)
    scheduler.lastEnd = 2.1 // cycle 2 may not be heard yet, but its notes are on their way
    press('Digit1')
    expect(state().staged!.at).toBe(3)
  })

  it('takes a change back when you press the key again', () => {
    evaluate(tracks('a', 'b'))
    mixer.mute('b')
    mixer.setLaunchQuant(1)
    press('Digit1')
    press('Digit1')
    expect(state().staged).toBeNull()
  })

  it('cancels with escape', () => {
    evaluate(tracks('a'))
    mixer.setLaunchQuant(1)
    press('Digit1')
    press('Escape')
    reach(3)
    expect(muted()).toEqual([])
  })

  it('still lands after the window loses focus', () => {
    evaluate(tracks('a'))
    mixer.setLaunchQuant(1)
    press('Digit1')
    window.dispatchEvent(new Event('blur'))
    reach(2.1)
    expect(muted()).toEqual(['a'])
  })

  it('applies changes at once while nothing plays, also those that were waiting', () => {
    evaluate(tracks('a', 'b'))
    mixer.setLaunchQuant(1)
    press('Digit1')
    scheduler.started = false
    wait(SYNC)
    expect(muted()).toEqual(['a'])
    press('Digit2')
    expect(muted()).toEqual(['a', 'b'])
  })

  it('saves what you hear at once, and leaves the queue alone', () => {
    evaluate(tracks('a', 'b'))
    mixer.mute('a')
    mixer.setLaunchQuant(1)
    press('Digit2')
    press('KeyS')
    expect(state().scenes[1]).toMatchObject({ muted: ['a'] })
    reach(2.1)
    expect(muted()).toEqual(['a', 'b'])
    expect(state().scenes[1]).toMatchObject({ muted: ['a'] })
  })
})

describe('other ways to play', () => {
  it('prepared: waits for alt, and then for the boundary', () => {
    evaluate(tracks('a', 'b'))
    mixer.setLaunchQuant(1)
    press('KeyP')
    press('Digit1')
    reach(2.5)
    expect(muted()).toEqual([])
    releaseAlt()
    expect(muted()).toEqual([])
    press('KeyP') // again, to add something
    press('Digit2')
    reach(3.5)
    expect(muted()).toEqual([])
    releaseAlt()
    reach(4.1)
    expect(muted()).toEqual(['a', 'b'])
  })

  it('makes a button wait, but not a knob', () => {
    const code = () => {
      note('c3')
        .lpf(knob('x', 0, 0, 1, 1))
        .gain(knob('y', 1))
        .p('a')
    }
    evaluate(code)
    mixer.assignKnob(1)
    mixer.setLaunchQuant(4)
    scheduler.lastEnd = 1.2
    const pressK = () => {
      key('keydown', 'KeyK')
      press('Digit1')
      key('keyup', 'KeyK')
    }
    const lpf = (cycle: number) => values('a', cycle)[0].cutoff
    pressK()
    mixer.set('y', 0.5)
    expect(state().live.params).toEqual({ y: 0.5 })
    expect([lpf(3), lpf(4)]).toEqual([0, 1])
    pressK() // takes it back
    expect(state().staged).toBeNull()
    pressK()
    reach(4.1)
    expect(state().live.params).toEqual({ x: 1, y: 0.5 })
    // on top of a scene that waits, and gone with the next one
    mixer.storeScene(2)
    scheduler.lastEnd = 4.2
    const recall = () => {
      key('keydown', 'KeyQ')
      press('Digit2')
      key('keyup', 'KeyQ')
    }
    recall()
    pressK()
    expect([lpf(7), lpf(8)]).toEqual([1, 0])
    recall()
    expect([lpf(7), lpf(8)]).toEqual([1, 1])
    pressK()
    mixer.set('x', 1) // the last change wins
    reach(8.1)
    expect(state().live.params.x).toBe(1)
  })

  it('sends a button back once it was heard, on a control for which that is all', () => {
    const undo = extend('looper', {
      live: { loopclear: { scale: (v) => v, params: () => [], springs: true } },
    })
    evaluate(() =>
      note('c3')
        .set(knob('x', 0, 0, 1, 1).withValue((loopclear) => ({ loopclear })))
        .gain(knob('y', 0, 0, 1, 1))
        .p('a'),
    )
    values('a', 0)
    mixer.assignKnob(1)
    const pressK = () => {
      key('keydown', 'KeyK')
      press('Digit1')
      key('keyup', 'KeyK')
    }
    const x = () => state().live.params.x ?? 0
    const goesBack = () => {
      expect(x()).toBe(1)
      wait(60)
      expect(x()).toBe(1)
      wait(100)
      expect(x()).toBe(0)
    }
    pressK()
    goesBack()
    mixer.setMode('momentary') // not before that when the key is up
    pressK()
    goesBack()
    mixer.setMode('immediate')
    mixer.set('y', 1)
    wait(500)
    expect(state().live.params.y).toBe(1)
    mixer.setLaunchQuant(4)
    scheduler.lastEnd = 1.2
    pressK()
    wait(500)
    expect(state().staged?.presses).toEqual({ x: 1 })
    scheduler.now = () => 3.9 // it is heard a quarter of a second later
    reach(4.1)
    wait(300)
    expect(x()).toBe(1)
    wait(100)
    expect(x()).toBe(0)
    evaluate(() =>
      note('c3')
        .gain(knob('x', 0, 0, 1, 1))
        .p('a'),
    )
    mixer.set('x', 1)
    wait(500)
    expect(x()).toBe(1) // it is for something that lasts now
    undo()
  })

  it('lands a button during a morph, which leaves it alone from then on', () => {
    evaluate(() => {
      note('c3')
        .lpf(knob('x', 0, 0, 1, 1))
        .gain(knob('y', 0, 0, 1))
        .p('a')
    })
    mixer.assignKnob(1)
    mixer.set('y', 1)
    mixer.storeScene(2)
    mixer.set('y', 0)
    mixer.setLaunchQuant(1)
    mixer.morphScene(2, 8) // from 2 to 10
    reach(3.2)
    key('keydown', 'KeyK')
    press('Digit1')
    key('keyup', 'KeyK')
    expect([3, 4, 9].map((cycle) => values('a', cycle)[0].cutoff)).toEqual([0, 1, 1])
    reach(4.1)
    expect(values('a', 9)[0]).toMatchObject({ cutoff: 1, gain: 0.875 })
    reach(10.1)
    expect(state().live.params).toEqual({ x: 1, y: 1 })
  })

  it('momentary: never waits', () => {
    evaluate(tracks('a'))
    play()
    mixer.setLaunchQuant(4)
    mixer.setMode('momentary')
    key('keydown', 'Digit1')
    expect(isOpen(20)).toBe(false)
    key('keyup', 'Digit1')
    expect(isOpen(20)).toBe(true)
  })
})

describe('the boundary', () => {
  const ramp = () =>
    note('c3')
      .fast(4)
      .set(knob('x', 100, 0, 1000).withValue((lpf) => ({ lpf })))
  const lpf = (events: any[]) => events.map((e) => e.lpf)

  // a scene with x at 900, queued while x is at 100
  const queueScene = (code: () => void) => {
    evaluate(code)
    mixer.set('x', 900)
    mixer.storeScene(2)
    mixer.set('x', 100)
    mixer.setLaunchQuant(1)
    key('keydown', 'KeyQ')
    press('Digit2')
    key('keyup', 'KeyQ')
    expect(state().staged!.at).toBe(2)
  }

  it('is exact for knobs, inside one query of the scheduler', () => {
    queueScene(() => ramp().p('a'))
    expect(lpf(values('a', 1.5, 2.5))).toEqual([100, 100, 900, 900])
    expect(state().live.params.x).toBe(100) // not applied yet, so the next track gets the same
    expect(lpf(values('a', 1.5, 2.5))).toEqual([100, 100, 900, 900])
  })

  it('is exact when the pattern has its own speed', () => {
    queueScene(() => ramp().fast(3).p('a'))
    expect(lpf(values('a', 1.75, 2))).toEqual([100, 100, 100])
    expect(lpf(values('a', 2, 2.25))).toEqual([900, 900, 900])
  })

  it('is exact for the ducking of a muted track', () => {
    evaluate(() => note('c3').fast(4).set({ duckorbit: 2 }).p('a'))
    play()
    mixer.setLaunchQuant(1)
    press('Digit1')
    expect(values('a', 1.5, 2.5).map((e) => 'duckorbit' in e)).toEqual([true, true, false, false])
  })

  it('closes and opens the gates when it is heard', () => {
    evaluate(tracks('a', 'b'))
    play()
    mixer.mute('b')
    wait(SYNC)
    mixer.setLaunchQuant(1)
    press('Digit1')
    press('Digit2')
    const gates = [20, 21].map((o) => __mixerGates.get(orbitNodes()[o].summingNode as any)!.gate.gain)
    const calls = gates.map((gain) => vi.spyOn(gain, 'setTargetAtTime'))
    scheduler.now = () => 1.9 // 0.1 cycles before: 0.2 s, and what you hear is 0.05 s behind now()
    reach(2.1)
    calls.forEach((spy, i) => {
      expect(spy).toHaveBeenCalledOnce()
      const [gain, time] = spy.mock.lastCall!
      expect(gain).toBe(i)
      expect(time).toBeCloseTo(0.25 - 0.02) // a little early, for the fade
    })
  })
})

// The mixer looks every 15 ms. What you do in between comes after a change whose notes are planned already.
describe('once the scheduler has passed a change', () => {
  const during = (armed: string, code: string, opts = {}) => {
    key('keydown', armed)
    press(code, opts)
    key('keyup', armed)
  }
  const heard = () => [state().live.params.x, muted(), state().scene]

  it.each([
    ['a mute', () => press('Digit1')],
    ['a button', () => during('KeyK', 'Digit1')],
    ['the fader', () => mixer.setFader(0.5)],
    ['a morph', () => during('KeyW', 'Digit1')],
    ['a morph back', () => during('KeyW', 'KeyR')],
    ['a morph to what was there before', () => during('KeyW', 'KeyR', { shiftKey: true })],
    ['escape', () => press('Escape')],
  ])('it lands before %s', (_, act) => {
    evaluate(() => {
      tracks('a', 'b')()
      knob('x', 100, 0, 1000)
      knob('press', 0, 0, 1, 1)
    })
    mixer.selectKnob(1)
    mixer.assignKnob(1)
    mixer.storeScene(1)
    mixer.set('x', 900)
    mixer.mute('b')
    mixer.storeScene(2)
    mixer.recallScene(1)
    mixer.morphScene(2, 0) // the fader
    mixer.setLaunchQuant(1)
    during('KeyQ', 'Digit2')
    scheduler.lastEnd = 2.1
    expect(heard()).toEqual([undefined, [], 1])
    act()
    expect(heard()).toEqual([900, ['b'], 2])
    wait(SYNC)
    expect(heard()).toEqual([900, ['b'], 2])
  })
})

describe('changes made while others wait', () => {
  it('from the console apply at once, and stay after landing', () => {
    evaluate(tracks('a', 'b', 'c'))
    mixer.setLaunchQuant(1)
    press('Digit1')
    mixer.mute('b')
    expect(muted()).toEqual(['b'])
    reach(2.1)
    expect(muted().sort()).toEqual(['a', 'b'])
  })

  it('in the code stay after landing', () => {
    evaluate(tracks('a', 'b'))
    mixer.setLaunchQuant(4)
    press('Digit1')
    evaluate(tracks('a', '_b'))
    reach(4.1)
    expect(muted().sort()).toEqual(['a', 'b'])
  })

  it('to the quantize setting move the boundary', () => {
    evaluate(tracks('a'))
    mixer.setLaunchQuant(8)
    press('Digit1')
    mixer.setLaunchQuant(1)
    expect(state().staged!.at).toBe(2)
    mixer.setLaunchQuant(0)
    expect(muted()).toEqual(['a'])
  })

  it('survive evaluating the prebake again', () => {
    evaluate(tracks('a'))
    mixer.setLaunchQuant(1)
    press('Digit1')
    install()
    reach(2.1)
    expect(muted()).toEqual(['a'])
  })
})

describe('the setting', () => {
  it('cycles with alt+b, and survives a page reload', () => {
    const seen = Array.from({ length: 5 }, () => {
      press('KeyB')
      releaseAlt()
      return state().launchQuant
    })
    expect(seen).toEqual([1, 2, 4, 8, 0])
    press('KeyB')
    releaseAlt()
    Reflect.deleteProperty(globalThis, '__mixerState')
    install()
    expect(state().launchQuant).toBe(1)
  })

  it('is in the console', () => {
    mixer.cycleLaunchQuant()
    expect(state().launchQuant).toBe(1)
  })

  it('applies what you picked in one menu when you go to another', () => {
    press('KeyG')
    press('KeyB')
    expect(state()).toMatchObject({ fillQuant: 'step', fillSteps: 4, picked: { launchQuant: 1 } })
    press('KeyH')
    expect(state()).toMatchObject({ launchQuant: 1, picked: { view: 'tracks' } })
  })

  it('only applies the setting you stop at, when alt is released', () => {
    evaluate(tracks('a', 'b'))
    mixer.setLaunchQuant(8)
    press('Digit1')
    releaseAlt()
    press('KeyB') // off
    expect(dock().mode.textContent).toContain('launch off 1 2 4 8')
    expect(dock().mode.querySelector('[style*=background]')!.textContent).toBe('off')
    expect([state().launchQuant, muted()]).toEqual([8, []])
    press('KeyB')
    releaseAlt()
    expect([state().launchQuant, state().staged!.at]).toEqual([1, 2]) // cycle 1 is decided
    reach(2.1)
    expect(muted()).toEqual(['a'])
    press('Digit2')
    for (let i = 0; i < 4; i++) press('KeyB') // off
    expect(muted()).toEqual(['a'])
    releaseAlt()
    expect(muted()).toEqual(['a', 'b'])
  })

  it('applies it before another key, and forgets it with escape or without the focus', () => {
    evaluate(tracks('a'))
    press('KeyB')
    press('Digit1')
    expect([state().launchQuant, muted()]).toEqual([1, []])
    press('KeyB')
    press('Escape')
    releaseAlt()
    expect([state().launchQuant, state().staged]).toEqual([1, null])
    press('KeyB')
    window.dispatchEvent(new Event('blur'))
    expect([state().launchQuant, state().picked]).toEqual([1, {}])
  })

  it('shows in the mode line, with a countdown', () => {
    evaluate(tracks('a'))
    mixer.setLaunchQuant(4)
    press('Digit1')
    const { mode, cells } = dock()
    expect(mode.textContent).toContain('launch 4')
    expect(mode.textContent).toMatch(/LANDS in 2\.8/)
    expect(cells[0].textContent).toContain('on → mute')
    key('keydown', 'KeyQ') // an armed key keeps its hint
    expect(dock().mode.textContent).toMatch(/RECALL.*LANDS/s)
  })
})
