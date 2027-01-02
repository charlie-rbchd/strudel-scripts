import * as strudel from '@strudel/core'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { installFeature } from '../../src/feature'
import { installMaster } from '../../src/master'
import { extend } from '../../src/shared/extensions'

const g = globalThis as any
const core = strudel as any
let time = 0 // of the audio, in seconds

class Param {
  minValue = -1e9
  maxValue = 1e9
  events: [value: number, at: number][] = []
  jumps: [value: number, at: number][] = []
  constructor(public value: number) {}
  setTargetAtTime(v: number, at: number) {
    this.events.push([Math.round(v), Math.round(at * 1000) / 1000])
    this.value = v
  }
  setValueAtTime(v: number, at = 0) {
    this.jumps.push([v, Math.round(at * 1000) / 1000])
    this.value = v
  }
  linearRampToValueAtTime = this.setValueAtTime
  cancelScheduledValues() {}
}
class Node {
  to = new Set<Node>()
  gain = new Param(1)
  frequency = new Param(350)
  Q = new Param(1)
  threshold = new Param(-24)
  ratio = new Param(12)
  knee = new Param(30)
  attack = new Param(0.003)
  release = new Param(0.25)
  constructor(
    readonly context: unknown,
    readonly options: any = {},
  ) {
    if (options.gain !== undefined) this.gain.value = options.gain
  }
  connect = (node: Node) => void this.to.add(node)
  disconnect = (node?: Node) => {
    if (!node) this.to.clear()
    else if (!this.to.delete(node)) throw new Error('not connected')
  }
  start() {}
  stop() {}
}
class Gain extends Node {}
class Filter extends Node {}
class Compressor extends Node {}
class Splitter extends Node {}
class Merger extends Node {}
class Worklet extends Node {
  port = { postMessage() {} }
  parameters = new Map([
    ['distort', new Param(0)],
    ['postgain', new Param(1)],
    ['ceiling', new Param(0)],
    ['seconds', new Param(0)],
  ])
  constructor(
    context: unknown,
    readonly name: string,
    options: any,
  ) {
    if (!loaded || (!name.endsWith('-processor') && !limiterLoaded)) throw new Error('not loaded')
    super(context, options)
  }
}
let loaded = true
let limiterLoaded = false

let output: { channelMerger: Node; destinationGain: Node }
let context: any
let scheduler: any
const newOutput = () => {
  output = { channelMerger: new Node(context), destinationGain: new Node(context) }
  output.channelMerger.connect(output.destinationGain)
}

// every way from the mix to the output, as the nodes on it. Without those that are fading out.
const ways = (node: Node = output.channelMerger, path: Node[] = []): Node[][] =>
  [...node.to].flatMap((next) => {
    if (next === output.destinationGain) return [path]
    return next instanceof Gain && next.gain.value === 0 ? [] : ways(next, [...path, next])
  })
const isClean = (node?: Node) => node instanceof Worklet && node.name.startsWith('level')
const effects = () => {
  expect(ways()).toHaveLength(1)
  const all = ways()[0].filter((node) => !(node instanceof Gain && node.gain.value === 1))
  return isClean(all[0]) ? all.slice(1) : all // the first takes out what isn't a sound
}
const names = () => effects().map((node) => node.constructor.name)

const pass = (seconds: number) => {
  for (let ms = 0; ms < seconds * 1000; ms += 5) {
    time += 0.005
    vi.advanceTimersByTime(5)
  }
}
const install = () => installFeature('master', installMaster)
function evaluate(code: () => void) {
  code()
  scheduler.pattern = core.pure(0)
  pass(0.2)
}

beforeEach(() => {
  vi.useFakeTimers()
  time = 0
  loaded = true
  limiterLoaded = false
  const audioWorklet = { addModule: async () => void (limiterLoaded = true) }
  Object.defineProperty((context = { destination: { channelCount: 2 }, audioWorklet }), 'currentTime', {
    get: () => time,
  })
  const { Pattern, signal, silence, registerControl } = core
  Object.assign(g, { Pattern, signal, silence, registerControl, GainNode: Gain, BiquadFilterNode: Filter })
  Object.assign(g, {
    DynamicsCompressorNode: Compressor,
    ConstantSourceNode: Node,
    AudioWorkletNode: Worklet,
  })
  Object.assign(g, { ChannelSplitterNode: Splitter, ChannelMergerNode: Merger, OfflineAudioContext: class {} })
  // one cycle per second, heard when it is played
  scheduler = { started: true, cps: 1, latency: 0, now: () => time, getTime: () => time }
  g.strudelMirror = { repl: { state: { pending: false }, scheduler } }
  newOutput()
  g.getSuperdoughAudioController = () => ({ output, audioContext: context })
  install()
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: () => {} }) // jsdom has neither
})
afterEach(() => {
  g.__masterCleanup()
  delete g.strudelMirror
  delete g.getSuperdoughAudioController
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('master', () => {
  it('leaves the output alone until it is used', () => {
    evaluate(() => {})
    expect([...output.channelMerger.to]).toEqual([output.destinationGain])
  })

  it('puts the effects in the order of Strudel, with its defaults', () => {
    evaluate(() => master((x: any) => x.postgain(0.5).compressor('-20:4'.split(':').map(Number)).lpf(800).distort(1)))
    expect(names()).toEqual(['Filter', 'Worklet', 'Compressor', 'Gain'])
    const [filter, , compressor, gain] = effects()
    expect([filter.frequency.value, filter.Q.value, gain.gain.value]).toEqual([800, 1, 0.5])
    expect([compressor.threshold.value, compressor.ratio.value, compressor.knee.value]).toEqual([-20, 4, 10])
    expect(console.warn).not.toHaveBeenCalled()
  })

  it('adds up when it is used more than once', () => {
    evaluate(() => {
      master((x: any) => x.lpf(800))
      master((x: any) => x.hpf(100))
    })
    expect(effects().map((node) => node.frequency.value)).toEqual([800, 100])
  })

  it('adds up what is there at the same time', () => {
    evaluate(() => master((x: any) => core.stack(x.lpf(core.sequence(100, 200, 300)), x.hpf(50))))
    const nodes = effects()
    expect(nodes.map((node) => node.frequency.value)).toEqual([100, 50])
    pass(0.3)
    expect(effects()).toEqual(nodes)
    expect(nodes.map((node) => node.frequency.value)).toEqual([200, 50])
  })

  it('goes when the code no longer has it, and not when the code has an error', () => {
    evaluate(() => master((x: any) => x.lpf(800)))
    const [filter] = effects()
    master((x: any) => x.hpf(100))
    g.strudelMirror.repl.state.evalError = new Error('typo')
    pass(0.2)
    expect(effects()).toEqual([filter])
    g.strudelMirror.repl.state.evalError = undefined
    evaluate(() => {})
    expect(names()).toEqual([])
  })

  it('waits for the rest of the code', () => {
    g.strudelMirror.repl.state.pending = true
    master((x: any) => x.lpf(800))
    pass(0.2)
    expect(names()).toEqual([])
    g.strudelMirror.repl.state.pending = false
    evaluate(() => {})
    expect(names()).toEqual(['Filter'])
  })

  it('keeps its nodes when only values change', () => {
    evaluate(() => master((x: any) => x.lpf(800)))
    const [filter] = effects()
    evaluate(() => master((x: any) => x.lpf(400)))
    expect(effects()).toEqual([filter])
    expect(filter.frequency.value).toBe(400)
  })

  it('changes on time with a pattern, and with a signal in between', () => {
    evaluate(() => master((x: any) => x.lpf(core.sequence(100, 200, 300, 400))))
    const [{ frequency }] = effects()
    frequency.events = []
    pass(1 - time + 0.6)
    expect(frequency.events).toEqual([
      [200, 0.25],
      [300, 0.5],
      [400, 0.75],
      [100, 1],
      [200, 1.25],
      [300, 1.5],
    ])
    evaluate(() => master((x: any) => x.lpf(core.saw.range(0, 1000))))
    frequency.events = []
    pass(0.1)
    expect(frequency.events.length).toBeGreaterThan(15)
    for (const [value, at] of frequency.events) expect(Math.abs(value - (at % 1) * 1000)).toBeLessThan(2)
  })

  it('has an effect only some of the time', () => {
    evaluate(() => master((x: any) => x.every(2, (x: any) => x.lpf(500))))
    expect(names()).toEqual(['Filter'])
    pass(1)
    expect(names()).toEqual([])
    pass(1)
    expect(names()).toEqual(['Filter'])
  })

  it('keeps the other effects as they are when one comes or goes', () => {
    evaluate(() =>
      master((x: any) =>
        x
          .lpf(800)
          .postgain(0.5)
          .every(2, (x: any) => x.hpf(100)),
      ),
    )
    const [low, high, gain] = effects()
    expect(high.frequency.value).toBe(100)
    pass(1)
    expect(effects()).toEqual([low, gain])
    pass(1)
    expect(names()).toEqual(['Filter', 'Filter', 'Gain'])
    expect([effects()[0], effects()[2]]).toEqual([low, gain])
  })

  it('changes the order of its own effects while they play, with nothing else in between', async () => {
    const withOrder = (order: string) => () =>
      master((x: any) => x.djf(0.4).tapestop(0.5).stutter(8).peaks(1).lpf(800).limit(-1).fxorder(order))
    evaluate(withOrder('peaks'))
    await vi.advanceTimersByTimeAsync(0)
    pass(0.2)
    const nodes = effects()
    const own = (nodes.slice(1) as Worklet[]).map(({ name }) => name)
    expect(own.map((name) => name.replace(/-[^-]*$/, ''))).toEqual(['peaks', 'stutter', 'tape-stop', 'djf', 'limiter'])
    evaluate(withOrder('tapestop:peaks'))
    const [filter, peaks, stutter, tapestop, djf, limiter] = nodes
    expect(effects()).toEqual([filter, stutter, tapestop, peaks, djf, limiter])
    evaluate(withOrder('peaks:djf'))
    expect(effects()).toEqual([filter, peaks, djf, stutter, tapestop, limiter])
    evaluate(() => master((x: any) => x.peaks(1).stutter(8)))
    expect(effects()).toEqual([peaks, stutter])
  })

  it('has what a fill can bring in from the start, at a value that does nothing', async () => {
    const fills = (make: () => unknown, controls: Set<string>) => {
      const pat = make()
      ;['cutoff', 'stutter'].forEach((name) => controls.add(name))
      return pat as any
    }
    const undo = extend('mixer', { fills })
    evaluate(() => {
      master((x: any) => x.hpf(100))
      master((x: any) => x.postgain(0.5))
    })
    undo()
    await vi.advanceTimersByTimeAsync(0)
    pass(0.2)
    const [, , stutter] = effects() as Worklet[]
    expect(names()).toEqual(['Filter', 'Gain', 'Worklet']) // a filter has nothing to prepare
    expect([stutter.name, stutter.parameters.get('seconds')!.value]).toEqual([expect.stringMatching(/^stutter/), 0])
  })

  it('has an effect before it comes, and keeps it', async () => {
    evaluate(() => master((x: any) => x.lpf(800).every(4, (x: any) => x.stutter(8))))
    await vi.advanceTimersByTimeAsync(0)
    pass(1.2)
    const [, stutter] = effects() as Worklet[]
    const seconds = stutter.parameters.get('seconds')!
    expect([stutter.name, seconds.value]).toEqual([expect.stringMatching(/^stutter/), 0])
    pass(3)
    expect([effects()[1], seconds.value]).toEqual([stutter, 0.125])
    pass(1)
    expect([effects()[1], seconds.value]).toEqual([stutter, 0])
  })

  it('starts from the first cycle again', () => {
    evaluate(() => master((x: any) => x.lpf(core.slowcat(100, 200))))
    pass(1)
    expect(effects()[0].frequency.value).toBe(200)
    scheduler.started = false
    pass(0.1)
    expect(effects()[0].frequency.value).toBe(200)
    const start = time + 0.1
    Object.assign(scheduler, { started: true, now: () => time - start })
    pass(0.05)
    expect(effects()[0].frequency.value).toBe(100)
  })

  it('tells which controls it does not have', () => {
    evaluate(() => master((x: any) => x.room(1).lpf(800)))
    expect(names()).toEqual(['Filter'])
    expect(vi.mocked(console.warn).mock.calls).toEqual([["master: room can't be used on the whole mix"]])
    expect(() => master((() => 1) as any)).toThrow('master needs a function')
  })

  it('waits for the worklets of Strudel', () => {
    loaded = false
    evaluate(() => master((x: any) => x.distort(1)))
    expect(names()).toEqual([])
    loaded = true
    pass(0.1)
    expect(names()).toEqual(['Worklet'])
  })

  it('limits last, once the limiter is there, and also while the prebake is evaluated again', async () => {
    evaluate(() => master((x: any) => x.limit(-1).djf(0.5).lpf(800)))
    expect(names()).toEqual([])
    await vi.advanceTimersByTimeAsync(0)
    pass(0.2)
    const [, djf, limiter] = effects() as Worklet[]
    expect([djf.name, limiter.name]).toEqual(['djf-processor', expect.stringMatching(/^limiter/)])
    expect(limiter.parameters.get('ceiling')!.value).toBe(-1)
    install()
    pass(0.1)
    await vi.advanceTimersByTimeAsync(0)
    pass(0.1)
    expect(effects()[2]).toBe(limiter)
    expect(console.warn).not.toHaveBeenCalled()
    g.__masterCleanup()
    expect(core.Pattern.prototype.limit).toBeUndefined()
  })

  it('takes out what is not a sound before the filters of Strudel, as soon as it can', async () => {
    evaluate(() => master((x: any) => x.lpf(800)))
    const [filter] = effects()
    await vi.advanceTimersByTimeAsync(0)
    pass(0.2)
    expect(ways()[0].filter((node) => isClean(node) || node === filter)).toEqual([expect.any(Worklet), filter])
  })

  it('repeats and stops in cycles, which change at once', async () => {
    scheduler.cps = 0.5
    evaluate(() => master((x: any) => x.stutter(core.sequence(8, 16)).tapestop(2)))
    await vi.advanceTimersByTimeAsync(0)
    pass(0.2)
    const [stutter, stop] = effects() as Worklet[]
    expect([stutter.name, stop.name]).toEqual([expect.stringMatching(/^stutter/), expect.stringMatching(/^tape-stop/)])
    expect(stutter.options.processorOptions.start).toBeGreaterThan(time - 0.2) // when it is first heard
    const seconds = stutter.parameters.get('seconds')!
    expect([seconds.value, stop.parameters.get('seconds')!.value]).toEqual([0.25, 4])
    pass(0.4)
    expect([seconds.value, seconds.events, seconds.jumps.length]).toEqual([0.125, [], 1])
  })

  it('has the other effects when the limiter can not be loaded', async () => {
    context.audioWorklet.addModule = async () => Promise.reject(new Error('blocked'))
    evaluate(() => master((x: any) => x.limit(-1).lpf(800)))
    await vi.advanceTimersByTimeAsync(0)
    pass(0.2)
    expect(names()).toEqual(['Filter'])
    expect(vi.mocked(console.warn).mock.calls).toEqual([
      [
        "master: glow, peaks, brine, sway, looper, grains, haze, shimmer, wow, flutter, tapespeed, wear, dropout, hiss, stutter, tapestop, level, limit can't be used: Error: blocked",
      ],
    ])
  })

  it('follows a new output', () => {
    evaluate(() => master((x: any) => x.lpf(800)))
    output.channelMerger.disconnect() // as Strudel does
    newOutput()
    pass(0.1)
    expect(names()).toEqual(['Filter'])
    expect(console.warn).not.toHaveBeenCalled()
  })

  it('leaves channels after the first two as they are', () => {
    context.destination.channelCount = 4
    evaluate(() => master((x: any) => x.lpf(800)))
    const direct = ways().filter((way) => !way.some((node) => node instanceof Filter))
    expect(direct.map((way) => way.map((node) => node.constructor.name))).toEqual([['Splitter', 'Merger']])
    expect(ways().length).toBeGreaterThan(1)
    g.__masterCleanup()
    expect([...output.channelMerger.to]).toEqual([output.destinationGain])
  })

  it('goes on when the prebake is evaluated again, and leaves nothing behind when it is removed', () => {
    evaluate(() => master((x: any) => x.lpf(800)))
    const [filter] = effects()
    install()
    pass(0.1)
    expect(effects()).toEqual([filter])
    g.__masterCleanup()
    expect([...output.channelMerger.to]).toEqual([output.destinationGain])
  })
})
