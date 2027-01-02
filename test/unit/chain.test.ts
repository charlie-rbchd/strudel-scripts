import { note } from '@strudel/core'
import { beforeEach, describe, expect, it } from 'vitest'
import { dock, evaluate, key, press, releaseAlt, state, SYNC, useMixer, values, wait } from './helpers'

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
// as the scheduler does, in small steps
const reach = (cycle: number) => {
  while (scheduler.lastEnd < cycle) {
    scheduler.lastEnd = Math.min(cycle, scheduler.lastEnd + 0.125)
    wait(SYNC)
  }
}
const x = () => Math.round(state().live.params.x)
const chain = (...scenes: number[]) => {
  key('keydown', 'KeyN')
  press('Minus') // 4 cycles each
  scenes.forEach((n) => press('Digit' + Math.abs(n), { shiftKey: n < 0 })) // below 0: glide into it
  press('Enter')
  key('keyup', 'KeyN')
}
// play or pause
const toggle = () => {
  key('keydown', 'KeyN')
  press(state().chain ? 'Period' : 'Enter')
  key('keyup', 'KeyN')
}
const lpf = (cycle: number) => values('a', cycle)[0].lpf

// scene 1 has x at 100, 2 has 200 with b muted, and 3 has 300
beforeEach(() => {
  Object.assign(scheduler, { started: true, lastEnd: 2 })
  globalThis.strudelMirror = { repl: { state: { pending: false }, scheduler } }
  evaluate(() => {
    note('c3')
      .set(knob('x', 100, 0, 1000).withValue((lpf) => ({ lpf })))
      .p('a')
    note('c3').p('b')
  })
  mixer.set('x', 300)
  mixer.storeScene(3)
  mixer.set('x', 200)
  mixer.mute('b')
  mixer.storeScene(2)
  mixer.set('x', 100)
  mixer.unmute('b')
  mixer.storeScene(1)
  mixer.setMorphLen(2)
})

describe('a chain of scenes', () => {
  const click = (step: number) => {
    wait(20)
    dock()
      .chain.querySelector(`[data-step="${step}"]`)!
      .dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }))
  }

  it('goes from scene to scene, and around', () => {
    chain(2, 3, 3, 1)
    const seen = []
    for (let cycle = 3; cycle < 24; cycle += 4) {
      reach(cycle)
      seen.push(state().scene)
    }
    expect(seen).toEqual([2, 3, 3, 1, 2, 3])
  })
  it('changes the notes exactly where the scene starts', () => {
    chain(2, 3)
    reach(5.875)
    expect([lpf(5), lpf(6)]).toEqual([200, 300])
    expect(x()).toBe(200)
    reach(6.75)
    expect(x()).toBe(300)
  })
  it('starts on the next boundary with launch quantization', () => {
    mixer.setLaunchQuant(4)
    reach(2.5)
    chain(2, 3)
    reach(3.9)
    expect(state().scene).toBe(1)
    reach(4.25)
    expect(state().scene).toBe(2)
  })
  it('glides into a scene, to be there when it starts', () => {
    chain(1, -3)
    reach(3.5)
    expect([lpf(3), lpf(4)]).toEqual([100, 100])
    reach(4.5)
    expect(lpf(5)).toBeCloseTo(200)
    expect(state().scene).toBe(1)
    reach(6.75)
    expect([x(), state().scene]).toEqual([300, 3])
  })
  it('leaves what you change until another scene starts', () => {
    chain(2, 2, 3)
    reach(3)
    mixer.set('x', 700)
    mixer.mute('a')
    reach(9.5)
    expect([x(), [...state().live.muted].sort()]).toEqual([700, ['a', 'b']])
    reach(11)
    expect([x(), [...state().live.muted]]).toEqual([300, []])
  })
  it('has the knobs of a short scene before that is heard, as its notes are planned by then', () => {
    mixer.playChain([
      { scene: 2, cycles: 1 },
      { scene: 3, cycles: 1 },
    ]) // from 2
    reach(2.75) // scene 3 is known by now
    expect([x(), state().morph?.scene]).toEqual([200, 3])
    expect([lpf(2.75), lpf(3)]).toEqual([200, 300])
  })
  it('goes on after a revert during a glide', () => {
    chain(1, -3)
    reach(5)
    press('KeyR')
    reach(7)
    expect([x(), state().scene]).toEqual([300, 3])
  })

  it.each([
    ['a recall', () => mixer.recallScene(1)],
    ['a morph', () => mixer.morphScene(1)],
    ['a restore', () => mixer.restore()],
    ['the fader', () => mixer.morphScene(1, 0)],
    ['moving the fader', () => mixer.setFader(0.5)],
    ['pauseChain', () => mixer.pauseChain()],
  ])('ends with %s', (_, end) => {
    chain(2, -3)
    reach(5)
    expect(state().chain).not.toBe(null)
    end()
    expect(state().chain).toBe(null)
    const { scene } = state()
    reach(5.25)
    reach(30)
    expect(state().scene === scene || state().scene === 1).toBe(true)
  })
  it('ends a morph and the fader, and lets go of its selection', () => {
    mixer.morphScene(3, 0)
    key('keydown', 'KeyW')
    key('keyup', 'KeyW')
    chain(2, 3)
    expect(state().fader).toBe(null)
    expect(state().selected).not.toBe(' fader')
  })
  it('goes on behind a scene that is held', () => {
    chain(1, 2)
    reach(3)
    mixer.setMode('momentary')
    key('keydown', 'KeyQ')
    key('keydown', 'Digit3')
    reach(7)
    expect([x(), state().scene]).toEqual([300, 2])
    key('keyup', 'Digit3')
    key('keyup', 'KeyQ')
    expect(x()).toBe(200)
  })

  it('leaves out a scene while it is empty', () => {
    chain(1, 2, 3)
    const opacity = () => {
      wait(20)
      return dock().chain.querySelector<HTMLElement>('[data-step="1"]')!.style.opacity
    }
    reach(3)
    mixer.clearScene(2)
    expect(opacity()).toBe('0.4')
    click(1)
    expect(state().place.to).toBe(null)
    reach(6.75)
    expect(state().scene).toBe(3)
    mixer.undoClear()
    expect(opacity()).toBe('')
    reach(10.75)
    expect(state().scene).toBe(1)
    reach(14.75)
    expect(state().scene).toBe(2)
  })
  it('stays where it is when all scenes are empty', () => {
    chain(1, 2)
    reach(3)
    mixer.clearScenes()
    reach(11)
    expect([state().scene, x()]).toEqual([1, 100])
  })
  it('plays on from the next scene when the one that it was paused in is empty', () => {
    chain(1, 2)
    reach(3)
    toggle()
    mixer.clearScene(1)
    toggle()
    reach(4.5)
    expect(state().scene).toBe(2)
  })

  describe('with a scene that waits for the boundary', () => {
    const queue = () => {
      mixer.setLaunchQuant(8)
      key('keydown', 'KeyQ')
      press('Digit3')
      key('keyup', 'KeyQ')
    }
    it('goes on until that lands', () => {
      chain(1, 2) // scene 2 is next at 6, and scene 1 at 10
      reach(3)
      queue()
      reach(6.75)
      expect([state().scene, !!state().chain, state().staged?.scene]).toEqual([2, true, 3])
      reach(8.25)
      expect([state().scene, x(), state().chain]).toEqual([3, 300, null])
      reach(11)
      expect(state().scene).toBe(3)
    })
    it('goes on when you cancel it', () => {
      chain(1, 2)
      reach(3)
      queue()
      press('Escape')
      reach(6.75)
      expect([state().scene, !!state().chain]).toEqual([2, true])
    })
    it('cancels a revert, which is not for the next scene', () => {
      chain(1, 2)
      reach(3)
      mixer.set('x', 700)
      mixer.setLaunchQuant(8)
      press('KeyR')
      expect(state().staged?.at).toBe(8)
      reach(8.5)
      expect([state().scene, x(), state().staged]).toEqual([2, 200, null])
    })
    it('ends when both land at once', () => {
      reach(3.5)
      chain(1, -2) // from 4 to 8
      reach(4.5)
      queue()
      reach(7.75)
      expect([state().scene, x()]).toEqual([1, 100]) // without the glide
      reach(8.5)
      expect([state().scene, x(), state().chain]).toEqual([3, 300, null])
    })
    it('cancels that when you play it or go to another scene', () => {
      chain(1, 2)
      reach(3)
      queue()
      key('keydown', 'KeyN')
      for (const code of ['BracketRight', 'Enter']) press(code)
      key('keyup', 'KeyN')
      expect(state().staged).toBe(null)
      reach(8.5)
      expect([state().scene, !!state().chain]).toEqual([2, true])
      toggle()
      queue()
      toggle()
      expect(state().staged).toBe(null)
    })
  })

  it('starts over when the music does', () => {
    chain(2, 3)
    reach(7)
    expect(state().scene).toBe(3)
    scheduler.started = false
    wait(SYNC * 2)
    expect([state().scene, x(), state().place.now?.scene]).toEqual([2, 200, 2])
    Object.assign(scheduler, { started: true, lastEnd: 0.125 })
    wait(SYNC)
    reach(3.9)
    expect(state().scene).toBe(2)
    reach(4.25)
    expect(state().scene).toBe(3)
  })

  it('gives the scenes that you add next another length', () => {
    key('keydown', 'KeyN')
    for (const code of ['Minus', 'Digit2', 'Minus', 'Digit3', 'Equal', 'Equal', 'Digit1', 'Equal']) press(code)
    key('keyup', 'KeyN')
    toggle()
    expect(state().steps.map(({ scene, cycles }) => [scene, cycles])).toEqual([
      [2, 4],
      [3, 2],
      [1, 8],
    ])
    const seen = []
    for (const cycle of [2.25, 5.75, 6.25, 7.75, 8.25, 15.75, 16.25]) {
      reach(cycle + 0.125)
      seen.push(state().scene)
    }
    expect(seen).toEqual([2, 2, 3, 3, 1, 1, 2])
  })
  it('glides for no longer than the scene before it lasts', () => {
    mixer.setMorphLen(8)
    mixer.playChain([
      { scene: 1, cycles: 2 },
      { scene: 2, cycles: 4 },
      { scene: 3, glide: true },
    ])
    reach(4.5)
    expect(state().morph!.begin).toBeGreaterThanOrEqual(4)
    expect(state().morph!.end).toBe(8)
  })
  it('glides on from the scene that it has just got to', () => {
    const scenes = [2, 3, 1].map((scene) => ({ scene, cycles: 2, glide: true }))
    mixer.playChain(scenes) // from 2
    while (state().morph?.scene !== 1) reach(scheduler.lastEnd + 0.125)
    expect(state().morph!.from).toEqual({ x: 300 })
  })
  it('starts with its first scene when it takes the place of another one', () => {
    chain(2, 3)
    reach(3)
    mixer.playChain([1, 3])
    reach(4.5)
    expect(state().scene).toBe(1)
  })
  it('has 8 scenes at most, and 8 cycles for each from code', () => {
    mixer.playChain([1, 2, 3, 1, 2, 3, 1, 2, 3])
    expect(state().steps.map(({ cycles }) => cycles)).toEqual(Array(8).fill(8))
  })
  it('goes on with Esc', () => {
    chain(1, -3)
    reach(5)
    press('Escape')
    reach(7)
    expect([x(), state().scene]).toEqual([300, 3])
  })
  it('pauses with . and plays with Enter, and goes on with the cycles that were left', () => {
    chain(2, 3)
    reach(8.5) // 2 of the 4 cycles of scene 3 are heard
    mixer.set('x', 700)
    toggle()
    wait(20)
    expect([state().chain, scenes(), state().scene]).toEqual([null, [2, 3], 3])
    expect(dock().chain.innerHTML).toContain('50%')
    reach(20.5)
    expect(state().scene).toBe(3)
    toggle() // from 21 to 23
    reach(22.75)
    expect([state().scene, x()]).toEqual([3, 700])
    reach(23.25)
    expect(state().scene).toBe(2)
    reach(26.75)
    expect(state().scene).toBe(2)
    reach(27.25)
    expect(state().scene).toBe(3)
  })
  it('goes back to the scene that it was in, after you went to another', () => {
    chain(2, 3)
    reach(8.5)
    mixer.recallScene(1)
    expect([state().chain, scenes()]).toEqual([null, [2, 3]])
    reach(12.5)
    toggle()
    reach(13.75)
    expect([state().scene, x()]).toEqual([3, 300])
    reach(15.25)
    expect(state().scene).toBe(2)
  })
  it('starts over when the music stopped while it was paused', () => {
    chain(2, 3)
    reach(8.5)
    toggle()
    scheduler.started = false
    wait(SYNC * 2)
    Object.assign(scheduler, { started: true, lastEnd: 0.5 })
    wait(SYNC)
    toggle()
    reach(1.5)
    expect(state().scene).toBe(2)
  })
  it('goes on with what you put in the place of the scene that it was in', () => {
    chain(1, 2, 3)
    reach(11)
    toggle()
    edit('Delete', 'Digit2')
    expect(scenes()).toEqual([1, 2, 2])
    toggle()
    reach(13)
    expect([state().scene, state().place.index]).toEqual([2, 2])
    toggle()
    edit('Delete', 'Delete', 'Delete', 'Digit3', 'Digit1') // another chain starts with its first scene
    toggle()
    reach(15)
    expect(state().scene).toBe(3)
  })
  it.each([
    ['] twice', () => edit('BracketRight', 'BracketRight', 'Enter'), 3],
    ['[, and around', () => edit('BracketLeft', 'BracketLeft', 'Enter'), 3],
    ['0', () => edit('BracketRight', 'Digit0', 'Enter'), 1],
    ['a click', () => click(1), 2],
    ['a click while you hold N', () => (key('keydown', 'KeyN'), click(1), press('Enter'), key('keyup', 'KeyN')), 2],
  ])('goes to another scene with %s, which gets its whole turn', (_, goTo, scene) => {
    chain(1, -2, 3) // scene 1 is heard from 2 to 6
    reach(3.5)
    mixer.set('x', 700)
    goTo()
    expect([state().scene, x(), !!state().chain]).toEqual([1, 700, true])
    reach(4.5)
    expect([state().scene, x()]).toEqual([scene, scene * 100])
    reach(7.5)
    expect(state().scene).toBe(scene)
    reach(8.5)
    expect(state().scene).toBe((scene % 3) + 1)
  })
  it('goes to another scene on the boundary, and from there when you move again before that', () => {
    chain(1, 2, 3)
    reach(3)
    mixer.setLaunchQuant(8)
    edit('BracketRight', 'Enter')
    edit('BracketRight', 'Enter')
    wait(20)
    expect(dock().chain.querySelector<HTMLElement>('[data-step="2"]')!.style.border).toContain('dashed')
    reach(7.75)
    expect(state().scene).toBe(1)
    reach(8.5)
    expect(state().scene).toBe(3)
  })
  it('turns back from a glide to go to another scene', () => {
    chain(1, -3, 2) // the glide is from 4 to 6
    reach(5.5)
    edit('BracketLeft', 'BracketLeft', 'Enter')
    expect([x(), lpf(5.75)]).toEqual([250, 250]) // where the notes that are planned have it
    reach(6.5)
    expect([state().scene, x()]).toEqual([2, 200])
  })
  it('pauses and plays with a click on its name', () => {
    const clickName = () => {
      wait(20)
      const name = dock().chain.querySelector('[data-r=toggle]')!
      name.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }))
    }
    chain(1, 2)
    reach(3.5)
    clickName()
    reach(8.5)
    expect([state().chain, state().scene]).toEqual([null, 1])
    clickName()
    expect(!!state().chain).toBe(true)
    reach(13.5)
    expect(state().scene).toBe(2)
  })
  it('stays paused when you click another scene, and starts there', () => {
    chain(1, 2, 3)
    reach(3.5)
    toggle()
    click(2)
    reach(8.5)
    expect([state().chain, state().scene]).toEqual([null, 1])
    toggle()
    reach(9.5)
    expect(state().scene).toBe(3)
    reach(13.5)
    expect(state().scene).toBe(1)
  })
  it('takes out any scene, and adds in its place', () => {
    chain(1, 2, 3)
    reach(3)
    edit('BracketRight', 'Delete')
    expect([scenes(), state().place.to]).toEqual([[1, 3], null])
    edit('BracketRight', 'Delete', 'Digit2', 'Digit3')
    expect(scenes()).toEqual([1, 2, 3])
    edit('Digit0', 'Delete') // the one that plays, which finishes its turn
    reach(5.5)
    expect([scenes(), state().scene]).toEqual([[2, 3], 1])
    reach(6.5)
    expect(state().scene).toBe(2)
  })
  it('changes how long the selected scene lasts, or else the next one that you add', () => {
    chain(1, 2, 3)
    edit('BracketRight', 'Equal', 'BracketRight', 'Minus', 'Digit1', 'Equal', 'Digit2')
    expect(state().steps.map(({ scene, cycles }) => [scene, cycles])).toEqual([
      [1, 8],
      [2, 2],
      [1, 2],
      [2, 4],
      [3, 4],
    ])
  })
  it('selects and changes lengths for as long as you hold the key', () => {
    chain(1, 2, 3)
    const hold = (code: string, times: number) => {
      for (let i = 0; i < times; i++) key('keydown', code, { repeat: i > 0 })
      key('keyup', code)
    }
    key('keydown', 'KeyN')
    press('Digit0') // the first one
    hold('BracketRight', 2)
    hold('Equal', 9)
    key('keyup', 'KeyN')
    expect(state().steps.map(({ cycles }) => cycles)).toEqual([4, 4, 64])
    key('keydown', 'KeyW')
    hold('Minus', 9)
    expect(state().morphLen).toBe(0) // by hand
    hold('Equal', 3)
    expect(state().morphLen).toBe(4)
    key('keyup', 'KeyW')
  })
  it('changes the length of the one that is selected after you took one out', () => {
    chain(1, 2, 3)
    edit('Digit0', 'Equal', 'BracketRight', 'Delete', 'Equal')
    expect(state().steps.map(({ scene, cycles }) => [scene, cycles])).toEqual([
      [1, 16],
      [3, 4],
    ])
  })
  it.each([
    ['longer', 3.5, 'Equal', 10],
    ['shorter', 3.5, 'Minus', 4],
    ['shorter than it has lasted, which ends it', 5.25, 'Minus', 6],
    ['longer during the glide to the next one', 5.25, 'Equal', 10],
  ])('makes the turn of the scene that plays %s', (_, at, code, end) => {
    chain(1, -3) // scene 1 is heard from 2 to 6
    reach(at)
    edit('Digit0', code)
    reach(end - 0.25)
    expect(state().scene).toBe(1)
    reach(end + 0.75)
    expect([state().scene, x()]).toEqual([3, 300])
  })
  it('shows what is selected, also after you took one out', () => {
    chain(1, 2, 3, 1)
    const selected = () => {
      wait(20)
      const steps = [...dock().chain.querySelectorAll<HTMLElement>('[data-step]')]
      return steps.findIndex((el) => el.style.color === 'var(--mx-bg)')
    }
    key('keydown', 'KeyN')
    expect(selected()).toBe(-1)
    press('Digit0')
    press('BracketRight')
    press('BracketRight')
    press('Delete')
    expect(selected()).toBe(1)
    press('BracketRight')
    expect(selected()).toBe(2)
    press('BracketRight')
    expect(selected()).toBe(-1) // where the next one comes
    press('BracketRight')
    expect(selected()).toBe(0)
    key('keyup', 'KeyN')
    expect([scenes(), state().place.to]).toEqual([[1, 2, 1], null])
  })
  it('shows where it is and where it goes while you hold the key, too', () => {
    chain(1, 2, 3)
    reach(4.5)
    edit('BracketLeft', 'BracketLeft', 'Enter') // to scene 3 at 5, which is one cycle after what is heard
    key('keydown', 'KeyN')
    wait(20)
    const steps = [...dock().chain.querySelectorAll('[data-step]')].map((el) => el.getAttribute('style')!)
    expect(steps.map((style) => [style.includes(' 75%'), style.includes('dashed')])).toEqual([
      [true, false],
      [false, false],
      [false, true],
    ])
    key('keyup', 'KeyN')
  })
  it('stays where it is when you select a scene and let go', () => {
    chain(1, 2, 3)
    reach(3)
    edit('BracketRight')
    edit('Digit0')
    expect([state().place.to, !!state().chain]).toEqual([null, true])
    reach(5.75)
    expect(state().scene).toBe(1)
    reach(6.5)
    expect(state().scene).toBe(2)
  })
  it('applies what you changed before it goes to a scene', () => {
    chain(1, 2)
    reach(3)
    key('keydown', 'KeyN')
    for (const code of ['BracketRight', 'Digit3', 'BracketLeft', 'Minus', 'Enter']) press(code)
    expect([state().steps.map(({ scene, cycles }) => [scene, cycles]), state().place.to?.scene]).toEqual([
      [
        [1, 4],
        [2, 4],
        [3, 2],
      ],
      3,
    ])
    press('Enter', { repeat: true })
    key('keyup', 'KeyN')
    reach(4.5)
    expect(state().scene).toBe(3)
  })
  const tapShift = () => {
    key('keydown', 'ShiftLeft', { key: 'Shift', shiftKey: true })
    key('keyup', 'ShiftLeft', { key: 'Shift' })
  }
  it('glides into the selected scene or not with a tap on Shift', () => {
    chain(1, 3)
    key('keydown', 'KeyN')
    tapShift() // nothing is selected
    press('Digit0')
    press('BracketRight')
    tapShift()
    key('keydown', 'ShiftLeft', { key: 'Shift', shiftKey: true })
    press('Digit2', { shiftKey: true }) // this one is for the digit
    key('keyup', 'ShiftLeft', { key: 'Shift' })
    key('keyup', 'KeyN')
    expect(state().steps.map(({ scene, glide }) => [scene, glide])).toEqual([
      [1, false],
      [3, true],
      [2, true],
    ])
  })
  it('turns back from a glide that you take away', () => {
    chain(1, -3)
    reach(5)
    key('keydown', 'KeyN')
    press('Digit0')
    press('BracketRight')
    tapShift()
    key('keyup', 'KeyN')
    const stopped = x()
    reach(5.9)
    expect([state().steps[1].glide, x()]).toEqual([false, stopped])
    reach(6.75)
    expect([state().scene, x()]).toEqual([3, 300])
  })
  it('gives way to the key or menu that you use next, and takes over again after that', () => {
    wait(4001)
    chain(1, 2)
    reach(3)
    const shows = () => {
      wait(20)
      const text = dock().mode.textContent!
      const chainText = dock().chain.textContent!
      return [
        chainText.includes('_') && 'chain',
        text.includes('RECALL') && 'recall',
        text.includes('1/16') && 'grid',
        /off.*1.*2.*4.*8/.test(text) && 'launch',
        text.includes('NEXT') && 'next',
      ].filter(Boolean)
    }
    key('keydown', 'KeyN')
    expect(shows()).toEqual(['chain', 'next'])
    key('keydown', 'KeyQ')
    expect(shows()).toEqual(['recall'])
    press('KeyB')
    expect(shows()).toEqual(['launch'])
    press('KeyG')
    expect(shows()).toEqual(['grid'])
    expect(state().launchQuant).toBe(1) // what was picked before applies
    key('keyup', 'KeyQ')
    press('Digit3') // N is still down
    expect(shows()).toEqual(['chain', 'next'])
    key('keyup', 'KeyN')
    expect(scenes()).toEqual([1, 2, 3])
  })
  it('shows an arrow where you add while Shift is down', () => {
    key('keydown', 'KeyN')
    key('keydown', 'ShiftLeft', { key: 'Shift', shiftKey: true })
    wait(20)
    expect(dock().chain.textContent).toContain('↗_')
    key('keyup', 'ShiftLeft', { key: 'Shift' })
    wait(20)
    expect(dock().chain.textContent).not.toContain('↗')
    key('keyup', 'KeyN')
  })

  it('undoes what you changed while you held N, as one change', () => {
    chain(1, 2, 3)
    reach(7)
    edit('Digit0', 'Equal', 'BracketRight', 'Delete', 'Digit3')
    expect(scenes()).toEqual([1, 3, 3])
    edit('BracketRight') // not a change
    press('KeyZ')
    expect(state().steps.map(({ scene, cycles }) => [scene, cycles])).toEqual([
      [1, 4],
      [2, 4],
      [3, 4],
    ])
    expect(state().place.index).toBe(1) // where it still is
    press('KeyZ')
    expect(scenes()).toEqual([1, 2, 3])
    reach(10.5)
    expect(state().scene).toBe(3)
  })
  it('plays from the selected scene while it is paused, and waits with a click', () => {
    chain(1, 2, 3)
    reach(3.5)
    toggle()
    click(2)
    expect([state().chain, state().place.to?.scene]).toEqual([null, 3])
    edit('BracketLeft', 'Enter') // scene 2
    reach(4.5)
    expect([state().scene, !!state().chain]).toEqual([2, true])
  })
  it('applies what you changed before it pauses, and only plays once', () => {
    chain(1, 2)
    reach(3.5)
    edit('Digit3', 'Period')
    expect([scenes(), state().chain]).toEqual([[1, 2, 3], null])
    toggle()
    reach(4.5)
    const { at } = state().chain!
    edit('Enter')
    expect(state().chain!.at).toBe(at)
    expect([...state().live.muted]).toEqual([]) // . alone mutes everything
  })
  it('goes back to the place for the next one, after the last', () => {
    chain(1, 2)
    reach(3)
    edit('BracketLeft', 'BracketLeft', 'BracketRight', 'Equal', 'Digit3')
    expect(state().steps.map(({ scene, cycles }) => [scene, cycles])).toEqual([
      [1, 4],
      [2, 4],
      [3, 8],
    ])
    edit('BracketLeft', 'Digit1', 'BracketLeft', 'Minus') // the one that you just added
    expect(
      state()
        .steps.map(({ scene, cycles }) => [scene, cycles])
        .at(-1),
    ).toEqual([1, 4])
  })
  it('goes around without that place when the chain is full', () => {
    mixer.playChain([1, 2, 3, 1, 2, 3, 1, 2])
    edit('Digit0', 'BracketLeft', 'Minus', 'BracketRight', 'Equal')
    expect(state().steps.map(({ cycles }) => cycles)).toEqual([16, 8, 8, 8, 8, 8, 8, 4])
  })
  it('undoes while you still hold N', () => {
    chain(1, 2)
    reach(3)
    edit('Digit3')
    key('keydown', 'KeyN')
    for (const code of ['BracketLeft', 'BracketLeft', 'Delete', 'KeyZ']) press(code) // only since N was pressed
    wait(20)
    expect(dock().chain.textContent!.replace(/\s+/g, ' ')).toContain('1 24 3')
    key('keyup', 'KeyN')
    expect(scenes()).toEqual([1, 2, 3])
  })
  it.each([
    ['is gone, which selects the one before it', 'BracketLeft', 2],
    ['is still there', 'Digit0', 1],
  ])('undoes while a scene is selected that %s then', (_, code, to) => {
    chain(1, 2)
    reach(3)
    edit('Digit3')
    key('keydown', 'KeyN')
    press(code)
    if (code === 'BracketLeft') press(code) // scene 3
    press('KeyZ')
    press('Enter')
    key('keyup', 'KeyN')
    expect([scenes(), state().place.to?.scene, !!state().chain]).toEqual([[1, 2], to, true])
  })
  it('undoes the only scene, which was selected', () => {
    wait(20)
    key('keydown', 'KeyN')
    for (const code of ['Digit2', 'BracketLeft', 'KeyZ']) press(code)
    expect(dock().mode.textContent).toMatch(/NEXT\s+1-9\s+add/)
    key('keyup', 'KeyN')
    expect(scenes()).toEqual([])
  })
  it('goes on as usual when you undo the scene that it was going to', () => {
    chain(1, 2)
    reach(3.5)
    edit('Digit3')
    edit('BracketLeft', 'BracketLeft', 'Enter')
    expect(state().place.to?.scene).toBe(3)
    press('KeyZ')
    expect(state().place.to).toBe(null)
    reach(6.5)
    expect(state().scene).toBe(2)
  })
  it('brings back a chain that you cleared, paused', () => {
    chain(1, 2)
    reach(3)
    edit('Delete', 'Delete')
    expect(scenes()).toEqual([])
    press('KeyZ')
    expect([scenes(), state().chain]).toEqual([[1, 2], null])
  })
  it('goes on from the same scene when you take out one before it', () => {
    chain(1, 2, 3)
    reach(7)
    edit('Digit0', 'Delete')
    expect([scenes(), state().place.index]).toEqual([[2, 3], 0])
    reach(10.5)
    expect(state().scene).toBe(3)
  })
  it('takes all scenes back while you hold Delete', () => {
    chain(1, 2, 3)
    key('keydown', 'KeyN')
    key('keydown', 'Delete')
    for (let i = 0; i < 5; i++) key('keydown', 'Delete', { repeat: true })
    key('keyup', 'Delete')
    key('keyup', 'KeyN')
    expect(scenes()).toEqual([])
  })
  it('does not play or stop when you press another key, or only change it', () => {
    chain(2, 3)
    toggle()
    edit('Digit1')
    edit('Equal')
    edit('KeyG')
    edit() // only looking
    edit('Digit7') // an empty scene
    expect([state().chain, scenes()]).toEqual([null, [2, 3, 1]])
    edit('Delete', 'Delete', 'Delete')
    expect(scenes()).toEqual([])
    toggle()
    expect(state().chain).toBe(null)
  })
  const edit = (...codes: string[]) => {
    key('keydown', 'KeyN')
    codes.forEach((code) => press(code))
    key('keyup', 'KeyN')
  }
  const scenes = () => state().steps.map((step) => step.scene)

  it('adds scenes to the one that plays, which goes on', () => {
    chain(2, 3)
    reach(7)
    edit('Digit1')
    expect(scenes()).toEqual([2, 3, 1])
    const seen = []
    for (const cycle of [9.75, 10.25, 13.75, 14.25]) {
      reach(cycle + 0.125)
      seen.push(state().scene)
    }
    expect(seen).toEqual([3, 1, 1, 2])
  })
  it('turns to a scene that you add while it glides to the first one', () => {
    chain(-1, 3)
    reach(9.5) // on its way to scene 1
    expect(x()).toBeLessThan(300)
    edit('Digit2')
    reach(10.75)
    expect([x(), state().scene]).toEqual([200, 2])
  })
  it('plays the scene that you take out until its turn is over', () => {
    chain(1, 2, 3)
    reach(11)
    expect(state().scene).toBe(3)
    edit('Delete', 'Delete')
    expect(scenes()).toEqual([1])
    reach(13.75)
    expect([x(), state().scene]).toEqual([300, 3])
    reach(14.5)
    expect([x(), state().scene]).toEqual([100, 1])
  })
  it('is cleared without scenes, when you let go, and stays where it is', () => {
    wait(4001) // what was stored is said first
    chain(2, 3)
    reach(3)
    key('keydown', 'KeyN')
    press('Delete')
    press('Delete')
    wait(20)
    expect(dock().mode.textContent).toContain('RELEASE to clear')
    expect(state().chain).not.toBe(null)
    key('keyup', 'KeyN')
    expect(state().chain).toBe(null)
    reach(20)
    expect([x(), state().scene]).toEqual([200, 2])
  })
  it('changes while nothing plays', () => {
    scheduler.started = false
    chain(2, 3)
    edit('Delete', 'Delete', 'Digit3', 'Digit1')
    wait(SYNC * 2)
    expect([scenes(), x(), state().scene]).toEqual([[3, 1], 300, 3])
    edit('Digit2')
    wait(SYNC * 2)
    expect([scenes(), state().scene]).toEqual([[3, 1, 2], 3])
  })
  it('leaves out scenes that are empty, and those that you take back', () => {
    key('keydown', 'KeyN')
    for (const code of ['Digit2', 'Digit7', 'Digit1', 'Backspace', 'Digit3']) press(code)
    key('keyup', 'KeyN')
    expect(state().steps.map((step) => step.scene)).toEqual([2, 3])
  })
  it('is shown while you make it and while it plays, in the place of the fader', () => {
    wait(4001) // what was stored is said first
    mixer.morphScene(3, 0)
    key('keydown', 'KeyN')
    press('Minus')
    press('Digit2')
    press('Equal')
    press('Digit3', { shiftKey: true })
    wait(20)
    const widths = [...dock().chain.querySelectorAll('span')].map((el) => parseInt(el.style.width)).filter((w) => w)
    expect(widths).toEqual([26, 32]) // 4 and 8 cycles
    expect(dock().chain.textContent!.replace(/\s+/g, ' ')).toContain('2 ↗3↗_8')
    expect(dock().fader.style.display).toBe('none')
    expect(dock().mode.textContent).toContain('NEXT')
    key('keyup', 'KeyN')
    wait(20)
    expect(dock().chain.style.display).toBe('none')
    expect(dock().fader.style.display).toBe('flex')
    toggle()
    releaseAlt()
    reach(3)
    wait(20)
    expect([dock().chain.style.display, dock().chain.style.opacity]).toEqual(['flex', '1'])
    expect(dock().mode.textContent).not.toContain('SCENE')
    mixer.pauseChain()
    wait(20)
    expect([dock().chain.style.display, dock().chain.style.opacity]).toEqual(['flex', '0.5'])
  })
})
