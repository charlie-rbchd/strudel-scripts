import type { FeatureContext } from '../feature'
import { createMeter } from '../live-input/meter'
import { extensions } from '../shared/extensions'
import { following, type Word, wordOf } from '../shared/follow'
import { valIn } from '../shared/range'
import * as strudel from '../shared/strudel'
import { defineWorklet, preload } from '../shared/worklet'

// levelOf('drums', min, max, curve): how loud a track is, as a control for another one. It listens to what comes out of
// the orbits of the track, after its effects and its mute. The mixer knows which orbits those are.

const FALL = 0.04 // seconds: drums stop sooner than a voice
const PATIENCE = 2000 // milliseconds for a track to be there, before it warns

interface Ear {
  node: AudioWorkletNode
  awake: ConstantSourceNode // or it would end when nothing plays
  level: number
}
interface Followed {
  since: number
  warned?: boolean
  ears: Map<AudioNode, Ear> // by the output of the orbit
}

// It runs in an audio worklet (see worklet.ts), so it can't use anything from outside the function.
export function createEarOf(meter: typeof createMeter, rate: number, fall: number) {
  const hear = meter(rate, fall)
  let blocks = 0
  let last = 0
  return function listen(this: { port: Pick<MessagePort, 'postMessage'> }, [input]: Float32Array[]) {
    const level = input ? hear(input) : 0
    if (blocks++ % 4 || level === last) return // each 10 ms
    this.port.postMessage((last = level))
  }
}
const ear = defineWorklet('level', [], { createMeter, createEarOf }, `createEarOf(createMeter, sampleRate, ${FALL})`)

export function installLevelOf(rt: FeatureContext) {
  // survives evaluating the prebake again, since what plays goes on reading it
  const followed = (globalThis.__levels ??= new Map<string, Followed>())
  const isReady = preload(rt, 'patterns', [ear])

  const add = (output: AudioNode): Ear => {
    const { context } = output
    const node = ear.create(context, { channelCount: 1, channelCountMode: 'explicit' })
    const awake = new ConstantSourceNode(context, { offset: 0 })
    awake.connect(node)
    awake.start()
    output.connect(node)
    const one: Ear = { node, awake, level: 0 }
    node.port.onmessage = ({ data }: MessageEvent<number>) => (one.level = data)
    return one
  }
  const remove = (output: AudioNode, { node, awake }: Ear) => {
    node.port.onmessage = null
    awake.stop()
    awake.disconnect()
    try {
      output.disconnect(node)
    } catch (_) {} // Strudel let go of the orbit already
  }
  const forget = (name: string) => {
    followed.get(name)?.ears.forEach((one, output) => remove(output, one))
    followed.delete(name)
  }

  const other = (name: string) => extensions().find((x) => x.level)?.level!(name)
  const levelOf = (name: string) => {
    const level = other(name)
    if (level !== undefined) return level
    return Math.max(0, ...[...(followed.get(name)?.ears.values() ?? [])].map(({ level }) => level))
  }

  const warn = (name: string, one: Followed) => {
    if (one.warned || performance.now() < one.since + PATIENCE) return
    const { mixer } = globalThis
    if (mixer?.tracks.includes(name)) return
    one.warned = true
    console.warn(
      mixer ? `levelOf: there is no track called ${name}` : `levelOf: tracks have no names without the mixer`,
    )
  }
  // the names in the code since the last one that worked, and what plays
  let named = new Set<string>()
  let playing = strudel.playing()
  const timer = setInterval(() => {
    if (playing !== (playing = strudel.playing())) {
      ;[...followed.keys()].filter((name) => !named.has(name)).forEach(forget)
      named = new Set()
    }
    followed.forEach((one, name) => {
      warn(name, one)
      const orbits = extensions().find((x) => x.orbitsOf)?.orbitsOf!(name).orbits ?? []
      const nodes = strudel.audioController()?.nodes ?? {}
      const outputs = new Set(orbits.flatMap((orbit) => nodes[orbit]?.output ?? []))
      one.ears.forEach((ear, output) => {
        if (outputs.has(output)) return
        remove(output, ear)
        one.ears.delete(output)
      })
      outputs.forEach((output) => {
        if (!one.ears.has(output) && isReady(output.context)) one.ears.set(output, add(output))
      })
    })
  }, 50)

  globalThis.levelOf = (track, min = 0, max = 1, shape = 'lin') => {
    const name = wordOf(track)
    named.add(name)
    if (other(name) === undefined && !followed.has(name))
      followed.set(name, { since: performance.now(), ears: new Map() })
    let curve = wordOf(shape) === 'log' ? ('log' as const) : ('lin' as const)
    if (curve === 'log' && (min <= 0 || max <= 0)) {
      console.warn('levelOf: log curve needs min > 0 and max > 0, using linear')
      curve = 'lin'
    }
    const read = () => valIn({ min, max, curve }, levelOf(name))
    return following(signal(read), ['level', name, min, max, curve].join(':'), read)
  }

  rt.onCleanup(() => {
    clearInterval(timer)
    if (rt.reinstalling) return
    ;[...followed.keys()].forEach(forget)
    Reflect.deleteProperty(globalThis, '__levels')
    Reflect.deleteProperty(globalThis, 'levelOf')
  })
}

declare global {
  var __levels: Map<string, Followed> | undefined
  var levelOf: (track: Word, min?: number, max?: number, curve?: Word) => Pattern
}
