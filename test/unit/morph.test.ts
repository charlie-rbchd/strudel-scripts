import { note } from '@strudel/core'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  evaluate,
  install,
  isOpen,
  key,
  dock,
  orbitNodes,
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

// Strudel's scheduler. It has asked for the events up to lastEnd, and half a cycle before that is heard.
const scheduler = {
  started: true,
  cps: 1,
  latency: 0.1,
  lastEnd: 0,
  clock: { duration: 0.1 },
  now: () => 0,
  getTime: () => 0,
}
const reach = (cycle: number) => {
  scheduler.lastEnd = cycle
  wait(SYNC)
}
const muted = () => [...state().live.muted]
const round = (v?: number) => v && Math.round(v * 1e6) / 1e6
const x = () => round(state().live.params.x)
const lpf = (cycle: number, end: number, track = 'a') => values(track, cycle, end).map((e) => round(e.lpf))
const sweep = (...args: [number?, number?, ('lin' | 'log' | number)?]) =>
  note('c3')
    .fast(4)
    .set(knob('x', 100, ...args).withValue((lpf) => ({ lpf })))

// scene 2 has x at 500 and b muted, and you are at 100 with everything on, in cycle 2
function prepare(code: () => void) {
  evaluate(code)
  mixer.set('x', 500)
  mixer.mute('b')
  mixer.storeScene(2)
  mixer.set('x', 100)
  mixer.unmute('b')
  mixer.storeScene(1)
}
const code = () => {
  sweep(0, 1000).p('a')
  tracks('b')()
}
const morph = (n = 2) => {
  key('keydown', 'KeyW')
  press('Digit' + n)
  key('keyup', 'KeyW')
}

beforeEach(() => {
  Object.assign(scheduler, { started: true, lastEnd: 2, now: () => scheduler.lastEnd - 0.5 })
  globalThis.strudelMirror = { repl: { state: { pending: false }, scheduler } }
})

describe('a morph', () => {
  it('gives each event the value of its own time', () => {
    prepare(code)
    morph()
    expect(lpf(1.5, 2.5)).toEqual([100, 100, 100, 125])
    expect(lpf(3.5, 4.25)).toEqual([250, 275, 300])
    expect(lpf(5.5, 6.5)).toEqual([450, 475, 500, 500])
  })

  it('also when the pattern has its own speed, and with links', () => {
    prepare(() => {
      sweep(0, 1000).fast(2).p('a')
      note('c3')
        .fast(4)
        .set(knobLink('x', 0, 1).withValue((lpf) => ({ lpf })))
        .p('b')
    })
    morph()
    expect(lpf(4, 4.5)).toEqual([300, 312.5, 325, 337.5])
    expect(lpf(4, 4.5, 'b')).toEqual([0.3, 0.325])
  })

  it('follows the curve of the knob, or its steps', () => {
    prepare(() => sweep(10, 1000, 'log').p('a'))
    morph()
    expect(lpf(4, 4.25)[0]).toBeCloseTo(Math.sqrt(100 * 500))
    evaluate(() => sweep(0, 1000, 100).p('a'))
    expect(lpf(3.5, 4.5)).toEqual([300, 300, 300, 300])
  })

  it('shows what is heard, and brings the mutes at the end', () => {
    prepare(code)
    play()
    morph()
    reach(4.5) // so 4 is heard
    expect([x(), muted(), state().scene]).toEqual([300, [], 1])
    reach(6.1)
    expect([muted(), state().scene]).toEqual([['b'], 2])
    expect(isOpen(21)).toBe(false)
    expect(x()).toBeCloseTo(460) // still on its way
    expect(lpf(6, 6.25)).toEqual([500])
    reach(6.5)
    expect([x(), state().morph]).toEqual([500, null])
    mixer.mute('a')
    mixer.revert()
    expect([x(), muted()]).toEqual([500, ['b']])
  })

  it('closes the gates when its end is heard', () => {
    prepare(code)
    play()
    morph()
    reach(5.9)
    const close = vi.spyOn(__mixerGates.get(orbitNodes()[21].summingNode as any)!.gate.gain, 'setTargetAtTime')
    reach(6.1) // half a cycle before that
    expect(close).toHaveBeenCalledOnce()
    const [gain, time] = close.mock.lastCall!
    expect(gain).toBe(0)
    expect(time).toBeCloseTo(0.4 - 0.02) // a little early, for the fade
  })

  it('can be undone', () => {
    prepare(code)
    mixer.set('x', 200)
    morph()
    reach(7)
    mixer.restore()
    expect([x(), muted()]).toEqual([200, []])
  })

  it('leaves out what you do by hand in the meantime', () => {
    prepare(() => {
      code()
      tracks('c')()
    })
    morph()
    reach(4.5)
    mixer.set('x', 50)
    mixer.mute('c')
    expect(lpf(5, 5.25)).toEqual([50])
    reach(7)
    expect([x(), muted().sort()]).toEqual([50, ['b', 'c']])
    expect(state().scenes[2]).toMatchObject({ muted: ['b'], params: { x: 500 } })
  })

  it('stops where it is with escape', () => {
    prepare(code)
    morph()
    reach(4.5)
    press('Escape')
    expect(x()).toBe(350) // where the notes that are planned already are
    reach(8)
    expect([x(), muted(), state().scene]).toEqual([350, [], 1])
  })

  it('goes on from there to another scene, by morph or at once', () => {
    prepare(code)
    morph()
    reach(4)
    morph(1)
    expect(lpf(4, 4.25)).toEqual([300])
    expect(lpf(5, 5.25)).toEqual([200])
    mixer.recallScene(2)
    expect([x(), muted(), state().morph]).toEqual([500, ['b'], null])
  })

  it('ends on a cycle, also when it starts between two', () => {
    prepare(code)
    scheduler.lastEnd = 2.3
    morph()
    expect(state().morph).toMatchObject({ begin: 2.3, end: 6 })
  })

  it('goes there at once while nothing plays, or when it stops', () => {
    prepare(code)
    morph()
    reach(3)
    scheduler.started = false
    wait(SYNC)
    expect([x(), muted(), state().morph]).toEqual([500, ['b'], null])
    morph(1)
    expect([x(), muted()]).toEqual([100, []])
  })

  it('goes back to the active scene with R', () => {
    prepare(code)
    mixer.set('x', 500)
    mixer.mute('a')
    key('keydown', 'KeyW')
    press('KeyR')
    key('keyup', 'KeyW')
    expect(lpf(4, 4.25)).toEqual([300])
    reach(7)
    expect([x(), muted(), state().scene]).toEqual([100, [], 1])
  })

  it('restores with shift+R what was there before, and back again', () => {
    prepare(code)
    mixer.set('x', 300)
    mixer.mute('a')
    mixer.recallScene(2)
    const restore = () => {
      key('keydown', 'KeyW')
      press('KeyR', { shiftKey: true })
      key('keyup', 'KeyW')
    }
    restore()
    expect(dock().mode.textContent).toContain('RESTORED in')
    expect(lpf(4, 4.25)).toEqual([400])
    reach(7)
    expect([x(), muted(), state().scene]).toEqual([300, ['a'], 1])
    expect([...state().saved.muted]).toEqual([]) // that of the scene
    restore()
    reach(12)
    expect([x(), muted(), state().scene]).toEqual([500, ['b'], 2])
  })

  it('has nothing to restore at first', () => {
    evaluate(code)
    mixer.morphRestore()
    expect(state().morph).toBeNull()
  })

  it('goes back to what the code says when no scene was stored', () => {
    evaluate(code)
    mixer.set('x', 500)
    mixer.morphBack()
    reach(4)
    mixer.mute('a')
    reach(7)
    expect([x(), muted()]).toEqual([100, ['a']])
    mixer.revert()
    expect(muted()).toEqual([])
  })

  it('does nothing for an empty slot', () => {
    prepare(code)
    morph(5)
    expect(state().morph).toBeNull()
  })

  it('goes on after the code or the prebake is evaluated again', () => {
    prepare(code)
    morph()
    reach(3)
    evaluate(tracks('b')) // without the knob
    evaluate(code)
    install()
    expect(dock().knobs.textContent).not.toContain('500') // it doesn't go there anymore
    reach(7)
    expect([x(), muted()]).toEqual([undefined, ['b']])
  })
})

describe('with the modes', () => {
  it('takes the place of a scene that you hold', () => {
    prepare(code)
    mixer.setMode('momentary')
    key('keydown', 'KeyQ')
    key('keydown', 'Digit2')
    expect([x(), muted()]).toEqual([500, ['b']])
    mixer.morphScene(2, 4)
    expect([x(), muted()]).toEqual([100, []])
    reach(4.5)
    key('keyup', 'Digit2')
    key('keyup', 'KeyQ')
    expect([x(), muted()]).toEqual([300, []])
  })

  it('starts on the launch boundary', () => {
    prepare(code)
    mixer.setLaunchQuant(4)
    morph()
    expect(state().morph).toMatchObject({ begin: 4, end: 8 })
    expect(lpf(3.5, 4.5)).toEqual([100, 100, 100, 125])
  })

  it('replaces one that is under way at once, and ends when that one would', () => {
    prepare(code)
    mixer.setLaunchQuant(4)
    morph() // from 4 to 8
    reach(6)
    morph(1)
    expect(state().morph).toMatchObject({ scene: 1, begin: 6, end: 8 })
    expect(lpf(6, 6.25)).toEqual([300]) // no jump
    expect(lpf(7, 7.25)).toEqual([200])
    reach(9)
    expect([x(), muted(), state().scene, state().morph]).toEqual([100, [], 1, null])
  })

  it('counts from the first one when it is replaced again, with the length it has by then', () => {
    prepare(code)
    scheduler.lastEnd = 2.3
    morph() // to 6
    reach(4)
    morph(1)
    expect(state().morph).toMatchObject({ begin: 4, end: 6 })
    reach(5.5)
    mixer.setMorphLen(8)
    morph()
    expect(state().morph).toMatchObject({ begin: 5.5, end: 10 })
    mixer.setMorphLen(1) // over already, so the next cycle
    morph(1)
    expect(state().morph).toMatchObject({ begin: 5.5, end: 6 })
    mixer.setLaunchQuant(4) // or the next boundary
    morph()
    expect(state().morph).toMatchObject({ begin: 5.5, end: 8 })
    reach(9)
    mixer.setLaunchQuant(0)
    mixer.setMorphLen(4)
    morph(1) // nothing to replace
    expect(state().morph).toMatchObject({ begin: 9, end: 13 })
  })

  it('waits for the boundary when the one it replaces has not started', () => {
    prepare(code)
    mixer.setLaunchQuant(4)
    mixer.set('x', 300)
    morph()
    reach(3)
    morph(1)
    expect(state().morph).toMatchObject({ scene: 1, begin: 4, end: 8 })
    expect(lpf(3.5, 4.5)).toEqual([300, 300, 300, 287.5])
  })

  it('lands a mute that was waiting on the boundary, also when it replaces a morph', () => {
    prepare(code)
    mixer.setLaunchQuant(4)
    morph()
    reach(6)
    press('Digit1')
    morph(1)
    reach(7)
    expect(muted()).toEqual([])
    reach(8.1)
    expect(muted()).toEqual(['a'])
    reach(13)
    expect(muted()).toEqual(['a'])
  })

  it.each(['before', 'after'])('keeps a mute that lands with it, queued %s it', (order) => {
    prepare(() => {
      code()
      tracks('c')()
    })
    mixer.setLaunchQuant(4)
    if (order === 'before') press('Digit3')
    morph()
    reach(4.1)
    if (order === 'after') {
      reach(6)
      press('Digit3') // lands on 8, as the morph does
    }
    reach(8.1)
    reach(9)
    expect(muted().sort()).toEqual(['b', 'c'])
  })

  it('waits for alt when it is prepared, with what else is queued', () => {
    prepare(code)
    press('KeyP')
    morph()
    press('Digit1')
    expect(dock().mode.textContent).toContain('morph to scene 2')
    expect(state().morph).toBeNull()
    releaseAlt()
    expect(state().staged).toBeNull()
    reach(7)
    expect([x(), muted().sort()]).toEqual([500, ['a', 'b']])
  })

  it('waits for alt when it is prepared to go back, or to go there at once while nothing plays', () => {
    prepare(code)
    mixer.set('x', 500)
    press('KeyP')
    key('keydown', 'KeyW')
    press('KeyR')
    expect(dock().mode.textContent).toContain('morph back')
    releaseAlt()
    reach(7)
    expect(x()).toBe(100)
    scheduler.started = false
    press('KeyP')
    morph()
    press('Digit1')
    releaseAlt()
    expect([x(), muted().sort()]).toEqual([500, ['a', 'b']])
  })

  it('goes on behind a scene that is held', () => {
    prepare(code)
    morph()
    mixer.setMode('momentary')
    key('keydown', 'KeyQ')
    key('keydown', 'Digit1')
    reach(4.5)
    expect(x()).toBe(100)
    expect(lpf(4.5, 4.75)).toEqual([100])
    key('keyup', 'Digit1')
    expect(x()).toBe(300)
    key('keydown', 'Digit1')
    reach(7)
    expect([x(), muted()]).toEqual([100, []])
    key('keyup', 'Digit1')
    expect([x(), muted()]).toEqual([500, ['b']])
  })
})

describe('in momentary mode', () => {
  const hold = (n: number) => {
    key('keydown', 'KeyW')
    key('keydown', 'Digit' + n)
    key('keyup', 'KeyW')
  }
  const letGo = (n: number) => key('keyup', 'Digit' + n)
  beforeEach(() => {
    prepare(code)
    mixer.set('x', 200)
    mixer.setMode('momentary')
  })

  it('only lasts while the key is down, and starts at once', () => {
    mixer.setLaunchQuant(4)
    hold(2)
    expect(lpf(2, 2.5)).toEqual([200, 218.75])
    reach(4.5)
    expect([x(), muted()]).toEqual([350, []])
    expect(dock().mode.textContent).toContain('SCENE 2 in 2.0')
    letGo(2)
    expect([x(), muted(), state().scene]).toEqual([200, [], 1])
    expect(lpf(4.5, 4.75)).toEqual([200])
    reach(8)
    expect([x(), muted()]).toEqual([200, []])
  })

  it('stays at the end until you let go', () => {
    play()
    hold(2)
    reach(6.1)
    expect(muted()).toEqual(['b'])
    expect(isOpen(21)).toBe(false)
    reach(9)
    expect([x(), muted(), state().scene]).toEqual([500, ['b'], 1])
    letGo(2)
    wait(SYNC)
    expect([x(), muted()]).toEqual([200, []])
    expect(isOpen(21)).toBe(true)
  })

  it('goes on from there to another one, and back', () => {
    hold(2)
    reach(4)
    hold(1)
    expect(lpf(4, 4.25)).toEqual([350])
    expect(lpf(6, 6.25)).toEqual([225])
    letGo(2) // not the one you hear
    expect(lpf(6, 6.25)).toEqual([225])
    hold(2)
    letGo(2)
    letGo(1)
    expect(x()).toBe(200)
  })

  it('goes there at once while nothing plays', () => {
    scheduler.started = false
    hold(2)
    expect([x(), muted()]).toEqual([500, ['b']])
    letGo(2)
    expect([x(), muted()]).toEqual([200, []])
  })

  it('leaves a knob you turn in the meantime to you, until you let go', () => {
    hold(2)
    reach(4)
    mixer.set('x', 50)
    reach(8)
    expect(x()).toBe(50)
    letGo(2)
    expect(x()).toBe(200)
  })

  it('covers one that lasts, which goes on', () => {
    mixer.setMode('immediate')
    morph() // ends on 6
    mixer.setMode('momentary')
    reach(3)
    hold(1)
    reach(9)
    expect([x(), muted()]).toEqual([100, []])
    letGo(1)
    expect([x(), muted(), state().scene]).toEqual([500, ['b'], 2])
  })
})

describe('its length', () => {
  it('changes with - and = while W is down, and survives a page reload', () => {
    key('keydown', 'KeyW')
    press('Equal')
    expect(dock().mode.textContent).toContain('- = 8 cycles')
    for (let i = 0; i < 9; i++) press('Equal')
    expect(state().morphLen).toBe(64)
    for (let i = 0; i < 9; i++) press('Minus')
    expect(state().morphLen).toBe(0)
    expect(dock().mode.textContent).toContain('by hand')
    press('Equal')
    expect(state().morphLen).toBe(1)
    press('Equal')
    Reflect.deleteProperty(globalThis, '__mixerState')
    install()
    expect(state().morphLen).toBe(2)
  })
})

it('shows where it goes, and when it gets there', () => {
  prepare(code)
  morph()
  reach(3)
  const { mode, knobs, cells, scenes } = dock()
  expect(mode.textContent).toContain('SCENE 2 in 3.5')
  expect(knobs.textContent).toContain('→ 500')
  expect(cells[1].textContent).toContain('on → mute')
  expect(scenes.querySelectorAll<HTMLElement>('span')[1].style.outline).toContain('dashed')
})
