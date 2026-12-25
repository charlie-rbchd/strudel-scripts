import * as core from '@strudel/core'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { evaluate as evaluateTracks, playing, state, useMixer, wait } from './helpers'

useMixer()

const g = globalThis as any

class FakeSource {
  offset = { value: 0, cancelScheduledValues: () => {}, setTargetAtTime: (v: number) => (this.offset.value = v) }
  constructor(
    readonly context: object,
    options: { offset: number },
  ) {
    this.offset.value = options.offset
  }
  start() {}
  stop() {}
}
let buses: Record<string, FakeSource>
beforeEach(() => {
  buses = {}
  const controller = { ...g.getSuperdoughAudioController(), buses }
  g.getSuperdoughAudioController = () => controller
  vi.stubGlobal('ConstantSourceNode', FakeSource)
  vi.stubGlobal('getSound', () => ({ data: { type: 'synth' } }))
})

// the scheduler, and what it asks the pattern for
let scheduler: { cps: number; pattern?: any; setPattern(pat: unknown): void }
beforeEach(() => {
  scheduler = {
    cps: 0.5,
    setPattern(pat) {
      this.pattern = pat
    },
  }
  g.strudelMirror = { repl: { state: { pending: false }, scheduler } }
})
afterEach(() => delete g.strudelMirror)
const evaluate = (code: () => void, all = (pat: any) => pat) =>
  evaluateTracks(() => {
    code()
    scheduler.setPattern(all(core.stack(...playing())))
  })
const values = (cycle = 0): any[] =>
  scheduler.pattern.queryArc(cycle, cycle + 1, { cyclist: 'cyclist' }).map((h: any) => h.value)

const note = () => core.note('c3') as any
const k = () => knob('k', 800, 100, 5000) as any
const play = (pat: () => any) => {
  evaluate(() => pat().p('a'))
  return values()[0]
}

describe('live knobs', () => {
  it('add the bus of the knob, minus the value the note starts with', () => {
    const { cutoff, bmod } = play(() => note().lpf(k()))
    expect(cutoff).toBe(800)
    expect(bmod.knob_cutoff).toEqual({ control: 'cutoff', bus: 'knob:cutoff:k', dc: -800, depthabs: 0.3 })
    expect(buses['knob:cutoff:k'].offset.value).toBe(800)
    mixer.set('k', 2000)
    wait(15)
    expect(buses['knob:cutoff:k'].offset.value).toBe(2000)
    expect(values()[0].bmod.knob_cutoff.dc).toBe(-2000)
  })

  it('come back after superdough is reset', () => {
    play(() => note().lpf(k()))
    delete buses['knob:cutoff:k']
    wait(15)
    expect(buses['knob:cutoff:k']).toBeDefined()
  })

  it('leave the bus modulation of the code alone', () => {
    const { bmod } = play(() => note().gain(0.5).bmod({ b: 1 }).lpf(k()))
    expect([...bmod.__ids]).toEqual([0, 'knob_cutoff'])
    expect(bmod[0]).toMatchObject({ bus: 1, control: 'gain' })
  })

  // what the bus of each note says now
  const heard = (notes: any[]) => {
    wait(15)
    return notes.map(({ bmod }) => buses[bmod.knob_cutoff.bus].offset.value)
  }
  it.each([
    ['calculated with', () => note().lpf(k().mul(2)), [2000]],
    [
      'added to later',
      () =>
        note()
          .lpf(k())
          .add((core as any).pure({ cutoff: 50 })),
      [1050],
    ],
    [
      'different for each note',
      () =>
        note()
          .fast(2)
          .lpf(k().mul((core as any).saw.add(1))),
      [1000, 1500],
    ],
    ['different within a chord', () => core.stack(note().lpf(k()), note().lpf(k().mul(3))), [1000, 3000]],
    ['made of two knobs', () => note().lpf(k().add(knob('l', 5, 0, 10))), [1005]],
  ])('follow a value that is %s', (_, pat, expected) => {
    evaluate(() => pat().p('a'))
    const notes = values()
    mixer.set('k', 1000)
    expect(heard(notes)).toEqual(expected)
  })

  it('keep the calculated values of notes when the code changes', () => {
    evaluate(() => note().lpf(k().mul(2)).p('a'))
    const notes = values()
    evaluate(() => note().lpf(k().mul(3)).p('a'))
    mixer.set('k', 1000)
    expect(heard(notes)).toEqual([1600])
  })

  it('ask again without deciding fills', () => {
    evaluate(() => note().lpf(k().mul(2)).fill(note()).p('a'))
    values()
    const decided = () => [...g.__mixerFillState.get('a').hist]
    expect(decided()).toEqual([[0, false]])
    mixer.set('k', 1000)
    wait(15)
    expect(decided()).toEqual([[0, false]])
  })

  it('leave a note as it is when a knob changed how many there are', () => {
    evaluate(() => {
      const some = () => Array.from({ length: Math.round(state().live.params.n ?? 1) }, note)
      knob('n', 1, 1, 9)
      const pat = new core.Pattern((s: any) => core.stack(...some()).query(s)) as any
      pat.lpf(k().mul(2)).p('a')
    })
    const notes = values()
    expect(notes).toHaveLength(1)
    mixer.set('n', 3)
    mixer.set('k', 1000)
    expect(heard(notes)).toEqual([1600])
  })

  it('are connected after all() is applied', () => {
    evaluate(
      () => note().lpf(k()).p('a'),
      (pat) => pat.set((core as any).pure({ cutoff: 300 })).pan(knob('p', 0.5, 0, 1)),
    )
    expect([...values()[0].bmod.__ids]).toEqual(['knob_pan'])
  })

  it('leave the scheduler as it was on teardown', () => {
    const { setPattern } = scheduler
    evaluate(() => note().p('a'))
    expect(scheduler.setPattern).not.toBe(setPattern)
    g.__mixerCleanup()
    expect(scheduler.setPattern).toBe(setPattern)
  })

  it('move a setting of the orbit itself, until a note sets it otherwise', () => {
    const value = { cancelScheduledValues: vi.fn(), setTargetAtTime: vi.fn() }
    const djf = () => values()[0]
    evaluate(() =>
      note()
        .djf(knob('d', 0.5, 0, 1))
        .p('a'),
    )
    expect(djf().bmod).toBeUndefined()
    const orbit = djf().orbit
    g.getSuperdoughAudioController().nodes[orbit] = { djfNode: { parameters: new Map([['value', value]]) } }
    wait(15)
    expect(value.setTargetAtTime).not.toHaveBeenCalled()
    mixer.set('d', 0.2)
    wait(30)
    expect(value.setTargetAtTime).toHaveBeenCalledTimes(1)
    expect(value.setTargetAtTime.mock.calls[0][0]).toBe(0.2)
    evaluate(() => {
      knob('d', 0.5, 0, 1)
      note().djf(0.7).p('a')
    })
    djf()
    mixer.set('d', 0.9)
    wait(30)
    expect(value.setTargetAtTime).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['was set again', () => note().lpf(k()).lpf(300)],
    ['the audio engine cannot change', () => note().attack(k())],
    ['needs whole numbers', () => note().lpf(800).lpshape(k())],
    ['this kind of sound does not have', () => note().s('white').note(k())],
    ['would only change half of', () => note().fm(2).note(k())],
    ['another modulator hides', () => note().fm2(2).fm(k())],
    ['has no reverb to change', () => note().room(knob('r', 0, 0, 1))],
  ])('stay out of a value that %s', (_, pat) => {
    expect(play(pat).bmod).toBeUndefined()
  })
})
