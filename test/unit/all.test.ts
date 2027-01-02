import { note } from '@strudel/core'
import { beforeEach, describe, expect, it } from 'vitest'
import { dock, evaluate, key, press, state, SYNC, useMixer, values, wait } from './helpers'

useMixer()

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
const NAMES = ['a.x', 'b.x', 'c.x', 'master.x', 'a.y']
const now = () =>
  NAMES.map((n) => Math.round((state().pressed[n] ?? state().live.params[n] ?? state().knobs[n].def) * 100) / 100)
const lpf = (track: string, cycle: number) => values(track, cycle)[0].lpf

// from 0 to 1, but c.x to 10
beforeEach(() => {
  Object.assign(scheduler, { started: true, lastEnd: 2 })
  globalThis.strudelMirror = { repl: { state: { pending: false }, scheduler } }
  evaluate(() => {
    note('c3')
      .set(knob('a.x', 0.5, 0, 1).withValue((lpf) => ({ lpf })))
      .p('a')
    note('c3')
      .set(knob('b.x', 0.2, 0, 1).withValue((lpf) => ({ lpf })))
      .p('b')
    note('c3').p('c')
    knob('c.x', 8, 0, 10)
    knob('master.x', 0.5, 0, 1)
    knob('a.y', 0.5, 0, 1)
  })
  state().selected = 'a.x'
})
const all = (fn: () => void) => {
  key('keydown', 'KeyA')
  fn()
  key('keyup', 'KeyA')
}
const times = (n: number, code: string) => Array.from({ length: n }).forEach(() => press(code))
const outlined = () =>
  [...dock().knobs.querySelectorAll<HTMLElement>('[data-r=label]')]
    .filter((label) => label.parentElement!.style.outline.includes('--mx-fg'))
    .map((label) => label.title)

describe('all', () => {
  it('turns the same knob of every track by the same share, also of muted ones', () => {
    mixer.mute('b')
    all(() => times(5, 'Equal'))
    expect(now()).toEqual([0.6, 0.3, 9, 0.5, 0.5])
    press('Equal')
    expect(now()).toEqual([0.62, 0.3, 9, 0.5, 0.5])
  })
  it('brings the differences back when you turn back', () => {
    all(() => {
      times(60, 'Minus')
      expect(now().slice(0, 3)).toEqual([0, 0, 0])
      times(40, 'Equal')
      expect(now().slice(0, 3)).toEqual([0.5, 0.2, 8])
    })
  })
  it('starts from where they are when you hold the key again', () => {
    all(() => times(60, 'Minus'))
    all(() => times(10, 'Equal'))
    expect(now().slice(0, 3)).toEqual([0.2, 0.2, 2])
  })
  it('goes on from where a scene put them', () => {
    mixer.set('b.x', 0.9)
    mixer.storeScene(2)
    mixer.set('b.x', 0.2)
    all(() => {
      press('Minus')
      mixer.recallScene(2)
      press('Minus')
      expect(now().slice(0, 3)).toEqual([0.48, 0.88, 7.8])
    })
  })
  it('puts all of them back to what is saved', () => {
    all(() => {
      times(5, 'Equal')
      press('Backspace')
    })
    expect(now().slice(0, 3)).toEqual([0.5, 0.2, 8])
  })
  it('turns only the selected one when it is not of a track', () => {
    state().selected = 'master.x'
    all(() => times(5, 'Equal'))
    expect(now()).toEqual([0.5, 0.2, 8, 0.6, 0.5])
  })
  it('jumps back in momentary mode', () => {
    mixer.setMode('momentary')
    all(() => {
      times(5, 'Equal')
      expect(now().slice(0, 3)).toEqual([0.6, 0.3, 9])
      expect(lpf('b', 3)).toBeCloseTo(0.3)
    })
    expect(now().slice(0, 3)).toEqual([0.5, 0.2, 8])
    expect(state().live.params).toEqual({})
  })
  it('jumps back when the mode changes while the key is down', () => {
    mixer.setMode('momentary')
    all(() => {
      times(5, 'Equal')
      press('Tab')
      expect(now().slice(0, 3)).toEqual([0.5, 0.2, 8])
    })
  })
  it('jumps back on the boundary with launch quantization, also after a second turn', () => {
    mixer.setMode('momentary')
    mixer.setLaunchQuant(4)
    all(() => times(5, 'Equal'))
    expect(now().slice(0, 3)).toEqual([0.6, 0.3, 9])
    all(() => times(5, 'Equal'))
    expect(now().slice(0, 3)).toEqual([0.7, 0.4, 10])
    expect([lpf('a', 3), lpf('a', 4)].map((v) => Math.round(v * 100) / 100)).toEqual([0.7, 0.5])
    reach(4.1)
    expect(now().slice(0, 3)).toEqual([0.5, 0.2, 8])
    expect(state().staged).toBe(null)
  })
  it('stays when it is prepared in momentary mode', () => {
    mixer.setMode('momentary')
    press('KeyP')
    all(() => times(5, 'Equal'))
    expect(now().slice(0, 3)).toEqual([0.6, 0.3, 9])
  })
  it('goes with a drag, which ends when the key is let go', () => {
    wait(20)
    const dial = dock().knobs.querySelector<HTMLElement>('[data-r=dial]')!
    dial.setPointerCapture = () => {}
    const to = (clientY: number, type = 'pointermove') =>
      dial.dispatchEvent(new MouseEvent(type, { clientY, buttons: 1 })) // 150px is the full range
    to(100, 'pointerdown')
    to(85)
    expect(now().slice(0, 3)).toEqual([0.6, 0.2, 8])
    all(() => {
      to(70)
      expect(now().slice(0, 3)).toEqual([0.7, 0.3, 9])
      wait(500)
    })
    to(40)
    expect(now().slice(0, 3)).toEqual([0.7, 0.3, 9])
  })
  it('outlines those that turn', () => {
    wait(20)
    expect(outlined()).toEqual(['a.x'])
    key('keydown', 'KeyA')
    wait(20)
    expect(outlined()).toEqual(['a.x', 'b.x', 'c.x'])
    expect(dock().mode.textContent).toContain('ALL')
    key('keyup', 'KeyA')
  })
  it('selects those that turn together as one', () => {
    const go = (code: string) => {
      press(code)
      return state().selected
    }
    state().selected = 'b.x'
    all(() => {
      expect(['a.y', 'master.x', 'a.x'].map(() => go('BracketRight'))).toEqual(['a.y', 'master.x', 'a.x'])
      expect(['master.x', 'a.y', 'a.x'].map(() => go('BracketLeft'))).toEqual(['master.x', 'a.y', 'a.x'])
    })
    press('BracketRight')
    expect(go('BracketRight')).toBe('b.x') // one by one again
  })
  it('turns a knob with steps by at least one', () => {
    evaluate(() => {
      note('c3').p('a')
      note('c3').p('b')
      knob('a.n', 0, 0, 4, 1)
      knob('b.n', 1, 0, 4, 1)
    })
    state().selected = 'a.n'
    all(() => press('Equal'))
    expect([state().live.params['a.n'], state().live.params['b.n']]).toEqual([1, 2])
  })
  it('is in the console', () => {
    mixer.nudgeAll('a.x', 0.1)
    expect(now().slice(0, 3)).toEqual([0.6, 0.3, 9])
  })
})
