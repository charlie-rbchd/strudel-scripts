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
  parameters = new Map()
}

let orbit: { summingNode: Node; output: Node }
const newOrbit = () => {
  orbit = { summingNode: new Node(context), output: new Node(context) }
  orbit.summingNode.connect(orbit.output)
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
  newOrbit()
  Object.assign(g, {
    GainNode: Node,
    ConstantSourceNode: Node,
    AudioWorkletNode: Worklet,
    OfflineAudioContext: class {},
  })
  g.registerChainEffect = (_: string, fn: typeof see) => (see = fn)
  g.getSuperdoughAudioController = () => ({ nodes: { 1: orbit } })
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
