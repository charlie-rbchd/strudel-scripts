import { note } from '@strudel/core'
import { beforeEach, describe, expect, it } from 'vitest'
import { dock, evaluate, install, key, press, releaseAlt, state, SYNC, tracks, useMixer, values, wait } from './helpers'

useMixer()

// It has asked for the events up to lastEnd, and half a cycle before that is heard
const scheduler = {
  started: true,
  cps: 1,
  latency: 0.1,
  lastEnd: 2,
  clock: { duration: 0.1 },
  now: () => scheduler.lastEnd - 0.5,
  getTime: () => 0,
}
const reach = (cycle: number) => {
  scheduler.lastEnd = cycle
  wait(SYNC)
}
const x = () => Math.round(state().live.params.x * 1e6) / 1e6
const muted = () => [...state().live.muted].sort()
const all = () => [x(), muted(), state().scene]

const code = () => {
  note('c3')
    .set(knob('x', 100, 0, 1000).withValue((lpf) => ({ lpf })))
    .p('a')
  note('c3')
    .set(knob('y', 1, 0, 10).withValue((lpf) => ({ lpf })))
    .p('b')
  tracks('c')()
}
const morph = (n = 2) => {
  key('keydown', 'KeyW')
  press('Digit' + n)
  key('keyup', 'KeyW')
}

// scene 2 has x at 500 and b muted, and you are in scene 1, at 100 with everything on
beforeEach(() => {
  Object.assign(scheduler, { started: true, lastEnd: 2 })
  globalThis.strudelMirror = { repl: { state: { pending: false }, scheduler } }
  evaluate(code)
  mixer.set('x', 500)
  mixer.mute('b')
  mixer.storeScene(2)
  mixer.set('x', 100)
  mixer.unmute('b')
  mixer.storeScene(1)
  mixer.setMorphLen(0)
})

describe('the fader', () => {
  it('moves the knobs at once, and the mutes and the scene at its ends', () => {
    morph()
    expect(all()).toEqual([100, [], 1])
    mixer.setFader(0.5)
    expect(all()).toEqual([300, [], 1])
    expect(values('a', 3)[0].lpf).toBeCloseTo(300)
    mixer.setFader(1)
    expect(all()).toEqual([500, ['b'], 2])
    mixer.setFader(0.25)
    expect(all()).toEqual([200, ['b'], 2])
    mixer.setFader(0)
    expect(all()).toEqual([100, [], 1])
    expect(state().scenes[2]).toMatchObject({ muted: ['b'], params: { x: 500 } })
  })
  it('goes with the keys, and leaves the knob that was selected as it was', () => {
    mixer.selectKnob(1)
    expect(state().selected).toBe('y')
    morph()
    for (let i = 0; i < 5; i++) press('Equal')
    expect(x()).toBeCloseTo(140)
    press('Backspace')
    expect(x()).toBe(100)
    mixer.assignKnob(1)
    expect(localStorage.getItem('mixer-knob-keys')).toBeNull()
    press('Escape')
    press('Equal')
    expect(x()).toBe(100)
    expect(state().live.params.y).toBeCloseTo(1.2)
  })
  it('is after the last knob', () => {
    morph()
    press('BracketRight')
    expect(state().selected).toBe('x')
    press('BracketLeft')
    press('Equal')
    expect(x()).toBeCloseTo(108)
    press('BracketLeft')
    expect(state().selected).toBe('y')
  })
  it('leaves out what you do by hand, and goes on with the rest', () => {
    mixer.set('y', 9)
    morph()
    mixer.setFader(0.5)
    mixer.set('x', 1500) // also beyond its range
    mixer.mute('c')
    mixer.setFader(0.25)
    expect([...all(), state().live.params.y]).toEqual([1500, ['c'], 1, 7])
    mixer.setFader(1)
    expect([...all(), state().live.params.y]).toEqual([1500, ['b', 'c'], 2, 1])
    mixer.setFader(0)
    expect([...all(), state().live.params.y]).toEqual([1500, ['c'], 1, 9])
  })
  it('starts where the notes that are planned already have the knobs', () => {
    mixer.morphScene(2, 4) // from 2 to 6
    reach(4) // 3.5 is heard
    mixer.morphScene(1, 0)
    expect(x()).toBe(300)
  })
  it('takes the place of a scene that you hold, and of one that waits', () => {
    const recall = () => {
      key('keydown', 'KeyQ')
      key('keydown', 'Digit2')
      key('keyup', 'KeyQ')
    }
    mixer.setLaunchQuant(4)
    recall()
    key('keyup', 'Digit2')
    expect(state().staged?.scene).toBe(2)
    morph()
    expect([state().staged, state().fader?.scene]).toEqual([null, 2])
    press('Escape')
    mixer.setMode('momentary')
    recall()
    expect(all()).toEqual([500, ['b'], 1])
    morph()
    expect(all()).toEqual([100, [], 1])
    mixer.setFader(0.5)
    key('keyup', 'Digit2')
    expect(all()).toEqual([300, [], 1])
  })
  it('lands the mutes on the beat, unless it is back by then', () => {
    mixer.setLaunchQuant(4)
    morph()
    const end = () => {
      for (let i = 0; i < 60; i++) press('Equal')
    }
    end()
    expect(all()).toEqual([500, [], 2])
    press('Backspace')
    expect(state().staged).toBeNull()
    end()
    reach(4.1)
    expect(all()).toEqual([500, ['b'], 2])
  })
  it('ends with another scene, a revert, a restore or escape', () => {
    const up = () => {
      morph()
      mixer.setFader(0.5)
      expect(state().fader).not.toBeNull()
    }
    for (const end of [() => mixer.recallScene(2), mixer.revert, mixer.restore, () => press('Escape')]) {
      up()
      end()
      expect(state().fader).toBeNull()
      mixer.recallScene(1)
    }
    up()
    press('Escape')
    mixer.setFader(1) // there is nothing to move
    expect(all()).toEqual([300, [], 1])
    mixer.restore()
    expect(x()).toBe(100)
  })
  it('goes on from where it is to another scene, by hand or by the clock', () => {
    morph()
    mixer.setFader(0.5)
    morph(1)
    mixer.setFader(0.5)
    expect(x()).toBe(200)
    mixer.morphScene(2, 4)
    expect(state().fader).toBeNull()
    press('Equal') // a knob, so the clock goes on
    expect(state().morph).not.toBeNull()
    reach(8)
    expect(all().slice(1)).toEqual([['b'], 2])
  })
  it('also works while nothing plays, in momentary mode, and when it was prepared', () => {
    scheduler.started = false
    mixer.setMode('momentary')
    morph()
    mixer.setFader(1)
    expect(all()).toEqual([500, ['b'], 2])
    mixer.setMode('immediate')
    press('KeyP')
    morph(1)
    press('Digit3')
    expect(state().fader?.scene).toBe(2)
    releaseAlt()
    mixer.setFader(1)
    expect(all()).toEqual([100, ['c'], 1])
  })
  it('goes back to the scene, from what you have now', () => {
    mixer.set('x', 900)
    key('keydown', 'KeyW')
    press('KeyR')
    key('keyup', 'KeyW')
    mixer.setFader(0.5)
    expect(x()).toBe(500)
    expect(dock().fader.textContent!.replace(/\s/g, '')).toBe('now1')
    mixer.setFader(1)
    expect(x()).toBe(100)
  })
  it('stays when the code or the prebake is evaluated again, without the knobs that are gone', () => {
    morph()
    mixer.setFader(0.5)
    evaluate(tracks('a', 'b'))
    evaluate(code)
    install()
    mixer.setFader(1)
    expect([state().live.params.x, muted()]).toEqual([undefined, ['b']])
  })
})

describe('during a morph by the clock', () => {
  beforeEach(() => mixer.setMorphLen(4)) // from 2 to 6

  it('shows how far it is, and takes over when you move it', () => {
    morph()
    reach(4.5)
    const { fader } = dock()
    expect(fader.style.display).toBe('flex')
    expect(fader.querySelector<HTMLElement>('[data-r=handle]')!.style.left).toBe('50%')
    mixer.setFader(0.25)
    expect(state().morph).toBeNull()
    reach(9)
    expect(all()).toEqual([200, [], 1])
    mixer.setFader(1)
    expect(all()).toEqual([500, ['b'], 2])
    mixer.setFader(0)
    expect(all()).toEqual([100, [], 1])
  })
  it('takes over with what was changed by hand', () => {
    morph()
    reach(4)
    mixer.mute('c')
    mixer.set('y', 5)
    mixer.setFader(0)
    mixer.setFader(1)
    expect([...all(), state().live.params.y]).toEqual([500, ['b', 'c'], 2, 5])
    mixer.setFader(0)
    expect([...all(), state().live.params.y]).toEqual([100, ['c'], 1, 5])
  })
  it('takes over right before the end, when the mutes are there already', () => {
    morph()
    reach(6.1)
    expect(muted()).toEqual(['b'])
    mixer.setFader(0.9)
    expect(all()).toEqual([460, ['b'], 2])
    mixer.setFader(0)
    expect(all()).toEqual([100, [], 1])
  })
  it('is gone after it', () => {
    morph()
    reach(8)
    expect(dock().fader.style.display).toBe('none')
  })
})

describe('in the dock', () => {
  it('shows both scenes, and what is on its way in between', () => {
    morph()
    mixer.setFader(0.5)
    const { fader, scenes, knobs, cells } = dock()
    expect(fader.textContent!.replace(/\s/g, '')).toBe('12')
    expect(fader.style.outline).toContain('var(--mx-fg)')
    expect(scenes.querySelectorAll<HTMLElement>('span')[1].style.outline).toContain('dashed')
    expect(knobs.textContent).toContain('→ 500')
    expect(cells[1].textContent).toContain('on → mute')
    mixer.setFader(1)
    expect(dock().knobs.textContent).not.toContain('→')
    mixer.setFader(0.5)
    expect(dock().knobs.textContent).toContain('→ 100')
    expect(dock().cells[1].textContent).toContain('mute → on')
    mixer.set('x', 50)
    expect(dock().knobs.textContent).not.toContain('→ 100') // it stays there
  })
  it('is dragged with the mouse, and back to its start with a double click', () => {
    morph()
    const track = dock().fader.querySelector<HTMLElement>('[data-r=rail]')!
    track.setPointerCapture = () => {}
    const move = (type: string, clientX: number, shiftKey = false) =>
      track.dispatchEvent(new MouseEvent(type, { clientX, shiftKey, buttons: 1 }))
    move('pointerdown', 10)
    move('pointermove', 60)
    expect(x()).toBe(300)
    move('pointermove', 500)
    expect(all()).toEqual([500, ['b'], 2])
    move('pointerup', 500)
    move('pointermove', 60)
    expect(x()).toBe(500)
    track.dispatchEvent(new MouseEvent('dblclick'))
    expect(all()).toEqual([100, [], 1])
  })
})
