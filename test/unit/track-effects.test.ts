import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { installTrackEffects } from '../../src/effects/track'
import { installFeature } from '../../src/feature'
import { extend } from '../../src/shared/extensions'

const g = globalThis as any
let time = 0 // of the audio, in seconds
const context = {
  get currentTime() {
    return time
  },
}

class Node {
  to: Node[] = []
  gain = { setValueAtTime() {}, linearRampToValueAtTime() {} }
  connect = (node: Node) => void this.to.push(node)
  disconnect = (node?: Node) => void (this.to = node ? this.to.filter((x) => x !== node) : [])
  start() {}
  stop() {}
  constructor(readonly context: unknown) {}
}
class Worklet extends Node {
  port = { postMessage() {} }
  values: Record<string, [value: number, at: number][]> = {} // that its parameters got
  parameters = {
    get: (name: string) => {
      const param = {
        minValue: -Infinity,
        maxValue: Infinity,
        cancelScheduledValues: () => param,
        setValueAtTime: (value: number, at: number) => void (this.values[name] ??= []).push([value, at]),
      }
      return param
    },
  }
}

let orbit: { summingNode: Node; output: Node }
let nodes: Record<string, typeof orbit>
const newOrbit = (number = 1) => {
  orbit = { summingNode: new Node(context), output: new Node(context) }
  orbit.summingNode.connect(orbit.output)
  nodes[number] = orbit
}
let see: (note: object) => void
let nodeOn: ReturnType<typeof installTrackEffects>
const play = (value: object) => see({ value: { orbit: 1, duration: 1, ...value }, audioContext: context, start: time })
const pass = (seconds: number) => {
  for (let i = 0; i < seconds * 10; i++) {
    time += 0.1
    vi.advanceTimersByTime(100)
  }
}
const install = () => installFeature('effects', (rt) => void (nodeOn = installTrackEffects(rt, () => true)))
const hasHaze = () => !!nodeOn(1, 'haze')

beforeEach(() => {
  vi.useFakeTimers()
  time = 0
  nodes = {}
  newOrbit()
  Object.assign(g, {
    GainNode: Node,
    ConstantSourceNode: Node,
    AudioWorkletNode: Worklet,
    OfflineAudioContext: class {},
  })
  g.registerChainEffect = (_: string, fn: typeof see) => (see = fn)
  g.getSuperdoughAudioController = () => ({ nodes, audioContext: context })
  install()
})
afterEach(() => {
  g.__effectsCleanup()
  delete g.registerChainEffect
  delete g.getSuperdoughAudioController
  vi.useRealTimers()
})

it('takes an effect out a while after a note without it, and then leaves the orbit as it was', () => {
  play({ haze: 0.5 })
  expect(orbit.summingNode.to).not.toEqual([orbit.output])
  pass(60)
  expect(hasHaze()).toBe(true) // the next note may have it too
  play({})
  pass(29)
  expect(hasHaze()).toBe(true) // it can still ring
  pass(2)
  expect(hasHaze()).toBe(false)
  expect(orbit.summingNode.to).toEqual([orbit.output])
})

it('has the values of the first note before that starts, but not for what would be heard by itself', () => {
  const values = (...names: string[]) => names.map((name) => (nodeOn(1, 'haze') as unknown as Worklet).values[name])
  const note = { haze: 0.5, hazewidth: 0.9, hazedecay: 0.7, tapestop: 1 }
  time = 5
  see({ value: { orbit: 1, duration: 1, ...note }, audioContext: context, start: 5.2 })
  expect(values('haze', 'hazewidth')).toEqual([
    [[0.5, 5], [0.5, 5.2]],
    [[0.9, 5], [0.9, 5.2]],
  ]) // prettier-ignore
  expect(values('hazedecay')[0].at(-1)).toEqual([0.7, 5.2])
  expect(values('hazedecay')[0][0][0]).not.toBe(0.7)
  expect((nodeOn(1, 'tapestop') as unknown as Worklet).values.seconds.every(([, at]) => at === 5.2)).toBe(true)
  // not for the next ones, as the one before may still be heard
  see({ value: { orbit: 1, duration: 1, ...note, haze: 0.8 }, audioContext: context, start: 6 })
  install()
  see({ value: { orbit: 1, duration: 1, ...note, haze: 0.9 }, audioContext: context, start: 7 })
  expect(values('haze')[0].slice(2)).toEqual([[0.8, 6], [0.9, 7]]) // prettier-ignore
})

it('has the orbit and the effects of notes that you may play at any time, for as long as they are in the code', () => {
  g.superdough = vi.fn(async ({ orbit }: { orbit: number }) => newOrbit(orbit))
  const queryArc = (_from: number, _to: number, { ahead }: { ahead?: boolean } = {}) =>
    ahead ? [{ value: { orbit: 3, channels: [3, 4], haze: 0.5 } }] : []
  const scheduler = { started: true, now: () => time, pattern: { queryArc } }
  g.strudelMirror = { repl: { scheduler } }
  pass(0.1)
  expect(g.superdough.mock.calls).toEqual([[{ s: '~', orbit: 3, channels: [3, 4] }, time + 0.1, 0]])
  expect((nodeOn(3, 'haze') as unknown as Worklet).values.haze).toEqual([[0.5, time]])
  pass(100)
  expect(nodeOn(3, 'haze')).toBeTruthy()
  scheduler.pattern = { queryArc: () => [] }
  const undo = extend('mixer', { tracksOn: () => [] })
  pass(70)
  expect(nodeOn(3, 'haze')).toBeUndefined()
  undo()
  delete g.strudelMirror
  delete g.superdough
})

it('starts over when Strudel makes the orbit again, as when it resets its audio', () => {
  play({ haze: 0.5 })
  const [before, first] = [orbit, nodeOn(1, 'haze')]
  newOrbit()
  pass(1)
  expect([hasHaze(), before.summingNode.to]).toEqual([false, [before.output]])
  play({ haze: 0.5 })
  expect(hasHaze()).toBe(true)
  expect(nodeOn(1, 'haze')).not.toBe(first)
})

it('goes on when the prebake is evaluated again, and leaves the orbit as it was once it is gone', () => {
  play({ haze: 0.5 })
  const first = nodeOn(1, 'haze')
  install()
  expect(nodeOn(1, 'haze')).toBe(first)
  g.__effectsCleanup()
  expect(orbit.summingNode.to).toEqual([orbit.output])
  expect(g.__trackEffects).toBeUndefined()
})

it('takes out those of a track that is gone from the code, once its last note is over', () => {
  let tracks = ['pad']
  const undo = extend('mixer', { tracksOn: () => tracks })
  play({ haze: 0.5 })
  pass(60)
  expect(hasHaze()).toBe(true)
  play({ haze: 0.5, duration: 20 })
  tracks = []
  pass(45)
  expect(hasHaze()).toBe(true)
  pass(10)
  expect(hasHaze()).toBe(false)
  expect(orbit.summingNode.to).toEqual([orbit.output])
  undo()
})
