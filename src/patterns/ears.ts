import type { FeatureContext } from '../feature'
import { createMeter } from '../live-input/meter'
import { extensions } from '../shared/extensions'
import * as strudel from '../shared/strudel'
import { defineWorklet, preload } from '../shared/worklet'

// Listens to tracks, for levelOf() and trigBy(): to what comes out of their orbits, after their effects and their mute.
// The mixer knows which orbits those are.

export const THRESHOLD = -40 // dB
const FALL = 0.04 // seconds: drums stop sooner than a voice
const PATIENCE = 2000 // milliseconds for a track to be there, before it warns

interface Ear {
  node: AudioWorkletNode
  awake: ConstantSourceNode // or it would end when nothing plays
  level: number
}
interface Followed {
  name: string // of the track
  by: string // the function that wants to know
  threshold?: () => number // dB, for its hits
  since: number
  warned?: boolean
  ears: Map<AudioNode, Ear> // by the output of the orbit
}

// These run in an audio worklet (see worklet.ts), so they can't use anything from outside the function.

// Whether a hit starts in a block: a sudden rise of the level
export function createHits(rate: number) {
  const RISE = 3 // times the energy of just before
  const APART = 0.05 * rate // samples between two hits
  const [up, down, along, back] = [0.001, 0.02, 0.06, 0.015].map((seconds) => 1 - Math.exp(-1 / rate / seconds))
  let [now, before, since] = [-1, 0, Infinity]
  let isOver = true // the last one, so that a long rise is a single hit
  return function hear(input: Float32Array, threshold: number) {
    const least = 10 ** (threshold / 10)
    let isHit = false
    // what sounds already when it starts to listen isn't a hit
    if (now < 0) now = before = input.reduce((sum, x) => sum + x * x, 0) / input.length
    for (const x of input) {
      const energy = x * x
      now += (energy - now) * (energy > now ? up : down)
      before += (now - before) * (now > before ? along : back) // soon back down, for a soft hit after a loud one
      since++
      const isRise = now > least && now > RISE * before
      if (isRise && isOver && since > APART) {
        isHit = true
        since = 0
      }
      isOver = !isRise && (isOver || now < 1.5 * before)
    }
    return isHit
  }
}
export function createEar(meter: typeof createMeter, hits: typeof createHits, rate: number, fall: number) {
  const hear = meter(rate, fall)
  const isHit = hits(rate)
  let blocks = 0
  let last = 0
  return function listen(
    this: { port: Pick<MessagePort, 'postMessage'> },
    [input]: Float32Array[],
    _output: Float32Array[],
    { threshold }: { threshold: number },
    frame: number,
  ) {
    const level = input ? hear(input) : 0
    if (input && isHit(input, threshold)) this.port.postMessage({ hit: frame / rate })
    if (blocks++ % 4 || level === last) return // each 10 ms
    this.port.postMessage((last = level))
  }
}
const ear = defineWorklet(
  'ear',
  [{ name: 'threshold', defaultValue: THRESHOLD, minValue: -100, maxValue: 0 }],
  { createMeter, createHits, createEar },
  `createEar(createMeter, createHits, sampleRate, ${FALL})`,
)

export function createEars(rt: FeatureContext) {
  // survives evaluating the prebake again, since what plays goes on reading it
  // by a key: levelOf() has one for each track, and each trigBy() its own, as that has its own threshold
  const followed = (globalThis.__ears ??= new Map<string, Followed>())
  const isReady = preload(rt, 'patterns', [ear])
  const hitFns: ((key: string, time: number) => void)[] = []

  const add = (output: AudioNode): Ear => {
    const { context } = output
    const node = ear.create(context, { channelCount: 1, channelCountMode: 'explicit' })
    const awake = new ConstantSourceNode(context, { offset: 0 })
    awake.connect(node)
    awake.start()
    output.connect(node)
    return { node, awake, level: 0 }
  }
  const hear = (key: string, one: Ear) => {
    one.node.port.onmessage = ({ data }: MessageEvent<number | { hit: number }>) => {
      if (typeof data === 'number') one.level = data
      else hitFns.forEach((fn) => fn(key, data.hit))
    }
  }
  const remove = (output: AudioNode, { node, awake }: Ear) => {
    node.port.onmessage = null
    awake.stop()
    awake.disconnect()
    try {
      output.disconnect(node)
    } catch (_) {} // Strudel let go of the orbit already
  }
  const forget = (key: string) => {
    followed.get(key)?.ears.forEach((one, output) => remove(output, one))
    followed.delete(key)
  }
  followed.forEach(({ ears }, key) => ears.forEach((one) => hear(key, one)))

  // something that isn't a track, such as the live input
  const other = (name: string) => extensions().find((x) => x.source?.(name) !== undefined)?.source!(name)
  const warn = (one: Followed) => {
    const { name } = one
    if (one.warned || performance.now() < one.since + PATIENCE) return
    const { mixer } = globalThis
    if (mixer?.tracks.includes(name) || other(name) !== undefined) return
    one.warned = true
    console.warn(
      mixer ? `${one.by}: there is no track called ${name}` : `${one.by}: tracks have no names without the mixer`,
    )
  }
  // the keys in the code since the last one that worked, and what plays
  let wanted = new Set<string>()
  let playing = strudel.playing()
  const timer = setInterval(() => {
    if (playing !== (playing = strudel.playing())) {
      ;[...followed.keys()].filter((key) => !wanted.has(key)).forEach(forget)
      wanted = new Set()
    }
    followed.forEach((one, key) => {
      const { name } = one
      warn(one)
      const orbits = extensions().find((x) => x.orbitsOf)?.orbitsOf!(name).orbits ?? []
      const nodes = strudel.audioController()?.nodes ?? {}
      const outputs = new Set([other(name) ?? [], orbits.flatMap((orbit) => nodes[orbit]?.output ?? [])].flat())
      one.ears.forEach((ear, output) => {
        if (outputs.has(output)) return
        remove(output, ear)
        one.ears.delete(output)
      })
      outputs.forEach((output) => {
        if (one.ears.has(output) || !isReady(output.context)) return
        const made = add(output)
        hear(key, made)
        one.ears.set(output, made)
      })
      const threshold = one.threshold?.()
      if (threshold !== undefined) one.ears.forEach(({ node }) => (node.parameters.get('threshold')!.value = threshold))
    })
  }, 50)

  rt.onCleanup(() => {
    clearInterval(timer)
    if (rt.reinstalling) return
    ;[...followed.keys()].forEach(forget)
    Reflect.deleteProperty(globalThis, '__ears')
  })
  return {
    follow(name: string, by: string, key = name, threshold?: () => number) {
      wanted.add(key)
      if (!followed.has(key)) followed.set(key, { name, by, threshold, since: performance.now(), ears: new Map() })
    },
    level: (name: string) => Math.max(0, ...[...(followed.get(name)?.ears.values() ?? [])].map(({ level }) => level)),
    onHit: (fn: (key: string, time: number) => void) => void hitFns.push(fn), // `time` is that of the audio
  }
}
export type Ears = ReturnType<typeof createEars>

declare global {
  var __ears: Map<string, Followed> | undefined
}
