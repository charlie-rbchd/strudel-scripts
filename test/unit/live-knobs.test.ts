import * as core from '@strudel/core'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { evaluate as evaluateTracks, playing, state, useMixer, wait } from './helpers'

useMixer()

const g = globalThis as any

class FakeSource {
  ramps: number[][] = []
  offset = {
    value: 0,
    cancelScheduledValues: () => (this.ramps = []),
    setTargetAtTime: (v: number) => (this.offset.value = v),
    setValueAtTime: () => {},
    linearRampToValueAtTime: (v: number, t: number) => this.ramps.push([t, v]),
  }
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

  it('reach the settings of an LFO', () => {
    const { bmod } = play(() =>
      note()
        .lpf(800)
        .lfo({ c: 'lpf', r: k(), depth: k().div(1000) }),
    )
    expect([...bmod.__ids]).toEqual(['knob_lfo/0/rate', 'knob_lfo/0/depth'])
    const { bus, ...rate } = bmod['knob_lfo/0/rate']
    expect(rate).toEqual({ control: 'lfo_0', subControl: 'rate', dc: -800, depthabs: 0.3 })
    expect(bmod['knob_lfo/0/depth']).toMatchObject({ subControl: 'depth', dc: -0.8, depthabs: 0.3 * 800 })
    mixer.set('k', 2000)
    wait(15)
    expect(buses[bus].offset.value).toBe(2000)
    expect(buses[bmod['knob_lfo/0/depth'].bus].offset.value).toBe(2)
    // a depth that is relative to something unknown
    expect(play(() => note().lfo({ c: 'pan', depth: k() })).bmod).toBeUndefined()
    expect(play(() => note().lpf(800).lfo({ sh: k() })).bmod).toBeUndefined()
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

  describe('with an envelope', () => {
    const held = { latency: 0.1, checkpoint: { cycles: 0, seconds: 1 } }
    const bus = (v: any) => buses[v.bmod.knob_lpenv.bus]

    it('draw the difference that the knob makes', () => {
      Object.assign(scheduler, held)
      const register = (core as any).register
      register('acid', (x: any, pat: any) => pat.lpf(100).lpenv(x.mul(9)).lpattack(0.5).lpsustain(1), false)
      const v = play(() => (note() as any).acid(knob('k', 0, 0, 1)))
      expect(v.bmod.knob_lpenv).toMatchObject({ control: 'cutoff', dc: 0, depthabs: 0.3 })
      expect(bus(v).ramps).toEqual([])
      mixer.set('k', 1 / 3)
      wait(15)
      // three octaves above 100 Hz at the end of the attack, which is 1.6 s on the audio clock
      const peak = bus(v).ramps.find(([t]) => Math.abs(t - 1.6) < 1e-6)
      expect(peak?.[1]).toBeCloseTo(700)
    })

    it('move the cutoff as part of it', () => {
      Object.assign(scheduler, held)
      const { bmod } = play(() => note().lpf(k()).lpenv(2))
      expect([...bmod.__ids]).toEqual(['knob_lpenv'])
    })

    it('name the part of the note that the level is on, until teardown', () => {
      Object.assign(scheduler, held)
      vi.stubGlobal('GainNode', class {})
      const node = new (globalThis as any).GainNode()
      const onTrigger = () => ({ node, nodes: { source: [] }, stop() {} })
      const sound = { data: { type: 'synth' }, onTrigger }
      vi.stubGlobal('getSound', () => sound)
      const v = play(() =>
        note()
          .s('sawtooth')
          .decay(knob('d', 0.5, 0, 9))
          .sustain(0),
      )
      expect(v.bmod.knob_level).toMatchObject({ control: 'busgain_level' })
      const handle = (sound.onTrigger as any)(0, v)
      expect(handle.nodes).toEqual({ source: [], busgain_level: [node] })
      g.__mixerCleanup()
      expect(sound.onTrigger).toBe(onTrigger)
    })

    it('is made once for a long note, not for every part of it', () => {
      Object.assign(scheduler, held)
      const v = play(() => note().slow(4).lpf(k()).lpenv(2))
      const rest = [...values(1), ...values(2)]
      expect(rest.map(({ cutoff, bmod }) => [cutoff, bmod])).toEqual([
        [800, undefined],
        [800, undefined],
      ])
      expect(Object.keys(buses)).toEqual([v.bmod.knob_lpenv.bus])
    })

    it('leave it alone when there is no telling when the note starts', () => {
      expect(play(() => note().lpf(100).lpenv(k())).bmod).toBeUndefined()
    })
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

  it('change every part of FM that belongs to a control', () => {
    const parts = (pat: () => any) => {
      const { __ids, ...modulators } = play(pat).bmod
      return Object.values(modulators).map((m: any) => [m.control, +(m.depthabs / 0.3).toFixed(3)])
    }
    expect(parts(() => note().fm(1).fm2(2).fm(k()))).toEqual([['busgain_fmi', 1]])
    expect(parts(() => note().freq(k()).fm(1).fmh(1.5))).toEqual([
      ['note', 1],
      ['lfo_fm1', 1.5],
      ['busgain_fmfrequency1', 1.5],
    ])
    expect(parts(() => note().freq(200).fm(1).fmh(k()))).toEqual([
      ['lfo_fm1', 200],
      ['busgain_fmfrequency1', 200],
    ])
  })

  it('start effects that are at 0 with too little to hear', () => {
    const zero = () => knob('z', 0, 0, 1)
    const { room, bmod } = play(() => note().room(zero()))
    expect(room).toBeGreaterThan(0)
    expect(room).toBeLessThan(0.0001)
    expect([...bmod.__ids]).toEqual(['knob_room'])
    expect(play(() => note().room(0).lpf(k())).room).toBe(0) // not without a knob
    expect(play(() => note().fm(zero())).fmi).toBeGreaterThan(0)
    // FM would keep the pitch envelope from following its knob
    const bent = play(() => note().penv(k()).fm(zero()))
    expect(bent.fmi).toBe(0)
  })

  it.each([
    ['was set again', () => note().lpf(k()).lpf(300)],
    ['the audio engine cannot change', () => note().phaser(1).phasersweep(k())],
    ['needs whole numbers', () => note().lpf(800).lpshape(k())],
    ['this kind of sound does not have', () => note().s('white').note(k())],
    [
      'would be heard when it only starts',
      () =>
        note()
          .phaser(1)
          .phaserdepth(knob('r', 0, 0, 1)),
    ],
  ])('stay out of a value that %s', (_, pat) => {
    expect(play(pat).bmod).toBeUndefined()
  })
})
