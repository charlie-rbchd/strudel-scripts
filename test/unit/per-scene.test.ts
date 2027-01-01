import * as core from '@strudel/core'
import { beforeEach, describe, expect, it } from 'vitest'
import { drawnValues, evaluate, key, playing, press, state, SYNC, useMixer, wait } from './helpers'

useMixer()

const { cat, s, note } = core as any
const scheduler: any = {
  started: true,
  cps: 1,
  latency: 0.1,
  lastEnd: 0,
  clock: { duration: 0.1 },
  now: () => scheduler.lastEnd - 0.5,
  getTime: () => 0,
}
const STEP = 0.125
// plays up to a cycle, as the scheduler does, and returns the sounds of the first track: [cycle, sound]
const play = (to: number) => {
  const sounds: [number, string][] = []
  while (scheduler.lastEnd < to) {
    const begin = scheduler.lastEnd
    scheduler.lastEnd += STEP
    const haps = playing()[0].queryArc(begin, begin + STEP, { cyclist: 'cyclist' })
    for (const h of haps as any[]) if (h.hasOnset()) sounds.push([h.whole.begin.valueOf(), h.value.s])
    wait(SYNC)
  }
  return sounds
}
const evaluateWith = (make: () => any) =>
  evaluate(() => {
    make().p('a')
    note('c3').p('b')
    knob('x', 0, 0, 1)
  })
const recall = (n: number) => {
  key('keydown', 'KeyQ')
  press('Digit' + n)
  key('keyup', 'KeyQ')
}

beforeEach(() => {
  scheduler.lastEnd = 0
  delete scheduler.pattern
  globalThis.strudelMirror = { repl: { state: { pending: false }, scheduler } } as any
  evaluateWith(() => cat(s('x'), s('y'), s('z')).perScene())
  for (const n of [3, 2, 1]) {
    mixer.set('x', n / 10)
    mixer.storeScene(n)
  }
  mixer.setLaunchQuant(2)
})

describe('perScene', () => {
  it('plays a cycle for each scene, where it lands', () => {
    expect(play(2.5)).toEqual([])
    recall(2)
    expect(play(4.5)).toEqual([[4, 'x']])
    expect(play(6.5)).toEqual([])
    recall(3)
    expect(play(10)).toEqual([[8, 'y']])
    recall(1)
    expect(play(13)).toEqual([[10, 'z']])
    recall(2)
    expect(play(16)).toEqual([[14, 'x']])
  })
  it('waits for the fill grid when a scene lands at once', () => {
    mixer.setLaunchQuant(0)
    play(1.125)
    recall(2)
    expect(play(4)).toEqual([[2, 'x']])
    mixer.setFillQuant('step', 4)
    play(5.125)
    recall(1)
    expect(play(8)).toEqual([[5.25, 'y']])
  })
  it('plays at the end of a morph', () => {
    play(1)
    mixer.morphScene(2, 4)
    expect(play(12)).toEqual([[6, 'x']])
  })
  it('plays with each other scene of a chain', () => {
    mixer.setLaunchQuant(0)
    play(1)
    mixer.playChain([
      { scene: 2, cycles: 2 },
      { scene: 3, glide: true, cycles: 2 },
      { scene: 3, cycles: 2 },
    ])
    const sounds = play(9.5)
    expect(sounds.map(([, sound]) => sound)).toEqual(['x', 'y', 'z', 'x']) // it goes around
    const [first] = sounds[0]
    expect(sounds.map(([at]) => at - first)).toEqual([0, 2, 6, 8])
  })
  it('stays silent with the fader', () => {
    play(4)
    mixer.morphScene(2, 0)
    mixer.setFader(1)
    expect(play(9)).toEqual([])
    mixer.setFader(0)
    expect(play(12)).toEqual([])
  })
  it('plays for the scene that you are in, also with a revert', () => {
    play(1)
    recall(1)
    expect(play(4)).toEqual([[2, 'x']])
    mixer.set('x', 0.9)
    mixer.morphScene(1, 2)
    expect(play(8)).toEqual([[6, 'y']])
    mixer.set('x', 0.9)
    mixer.morphBack(2)
    expect(play(12)).toEqual([[10, 'z']])
    mixer.set('x', 0.9)
    press('KeyR')
    expect(play(16)).toEqual([[12, 'x']])
    mixer.setLaunchQuant(0)
    play(16.5)
    press('KeyR')
    expect(play(19)).toEqual([[17, 'y']])
  })
  it('plays with a restore that changes the scene', () => {
    play(1)
    recall(2)
    play(5)
    recall(3)
    expect(play(9)).toEqual([[6, 'y']])
    press('KeyR', { shiftKey: true })
    expect(play(12)).toEqual([[10, 'z']])
    expect(state().scene).toBe(2)
  })
  it('stays silent when you store, cancel or hold a scene, or mute a track', () => {
    play(1)
    mixer.storeScene(4)
    recall(2)
    press('Escape')
    press('Digit2')
    expect(play(5)).toEqual([])
    mixer.setMode('momentary')
    key('keydown', 'KeyQ')
    key('keydown', 'Digit3')
    expect(play(8)).toEqual([])
    key('keyup', 'Digit3')
    key('keyup', 'KeyQ')
    expect(play(10)).toEqual([])
  })
  it('starts over when playback stops, and leaves out what you did meanwhile', () => {
    play(1)
    recall(2)
    play(4)
    scheduler.started = false
    wait(2000)
    mixer.recallScene(1)
    Object.assign(scheduler, { started: true, lastEnd: 0 })
    expect(play(2.5)).toEqual([])
    recall(3)
    expect(play(6)).toEqual([[4, 'x']])
  })
  it('cuts off what is still to come of the one before', () => {
    mixer.setLaunchQuant(0)
    mixer.setFillQuant('step', 4)
    evaluateWith(() => cat(s('x').fast(4), s('y').fast(4)).perScene())
    play(1.125)
    recall(2)
    const before = play(1.625)
    recall(3)
    expect([...before, ...play(4)]).toEqual([
      [1.25, 'x'],
      [1.5, 'x'],
      [1.75, 'y'],
      [2, 'y'],
      [2.25, 'y'],
      [2.5, 'y'],
    ])
  })
  it('works on a part of a track, whatever its speed', () => {
    evaluateWith(() => cat(s('x'), s('y')).perScene().fast(2))
    play(1)
    recall(2)
    expect(play(4)).toEqual([
      [2, 'x'],
      [2.5, 'x'],
    ])
  })
  it('is drawn as it was played', () => {
    play(1)
    recall(2)
    play(3)
    expect([1, 2, 3].map((cycle) => drawnValues('a', cycle).map((v) => v.s))).toEqual([[], ['x'], []])
  })
})
