import type { FeatureContext } from '../feature'
import type { Controls } from '../shared/controls'
import { extend, type LiveControl } from '../shared/extensions'
import * as strudel from '../shared/strudel'
import { clampGrain, GRAIN_CONTROLS, type GrainControl, grainClock, grains } from './grains'

// The grains of a track. They are on its orbit rather than on its notes, as they play what was heard before. The latest
// note sets them, and turns them off when it doesn't have them.

const FADE = 0.01 // seconds, between the sound with and without them
const IDLE = 30 // seconds without a note that has them, after which they are taken out again

// what is between the notes of an orbit and its output
interface Insert {
  context: BaseAudioContext
  input: AudioNode[] // the two below, side by side
  node: AudioWorkletNode
  around: GainNode // for the sound without them, until the worklet runs and once they go
  out: GainNode
  awake: ConstantSourceNode // the worklet would end when no note plays
  own?: Strudel.Orbit['getDjf']
  since: number | null // the time at which they were turned off
  isStopped: boolean
  isMuted?: boolean
}

export function installTrackGrains(rt: FeatureContext, isReady: (context: BaseAudioContext) => boolean) {
  // survives evaluating the prebake again, since it goes on sounding
  const inserts = (globalThis.__grains ??= new Map<Strudel.Orbit, Insert>())
  const param = (insert: Insert | undefined, name: string) => insert?.node.parameters.get(name)

  const connect = (from: AudioNode, insert: Insert) => insert.input.forEach((node) => from.connect(node))
  const add = (orbit: Strudel.Orbit, context: BaseAudioContext) => {
    const stereo = { channelCount: 2, channelCountMode: 'explicit' } as const
    const node = grains.create(context, { ...stereo, outputChannelCount: [2] })
    const around = new GainNode(context, stereo)
    const out = new GainNode(context, { ...stereo, gain: 0 })
    const awake = new ConstantSourceNode(context, { offset: 0 })
    awake.connect(node)
    awake.start()
    const insert: Insert = { context, input: [node, around], node, around, out, awake, since: null, isStopped: false }
    const last = orbit.djfNode ?? orbit.summingNode
    last.disconnect(orbit.output)
    connect(last, insert)
    node.connect(out).connect(orbit.output)
    around.connect(orbit.output)
    fade(insert, 1, context.currentTime + 0.02)
    // superdough puts it right in front of the output, and takes away all that was there
    if (orbit.getDjf) {
      insert.own = orbit.getDjf
      orbit.getDjf = function (...args) {
        const isNew = !orbit.djfNode
        const djf = insert.own!.apply(orbit, args)
        if (isNew) {
          djf.disconnect(orbit.output)
          connect(djf, insert)
        }
        return djf
      }
    }
    inserts.set(orbit, insert)
    return insert
  }
  const fade = ({ around, out }: Insert, to: 0 | 1, at: number) => {
    for (const [gain, value] of [
      [out.gain, to],
      [around.gain, 1 - to],
    ] as const) {
      gain.setValueAtTime(1 - value, at)
      gain.linearRampToValueAtTime(value, at + FADE)
    }
  }
  const remove = (orbit: Strudel.Orbit, insert: Insert) => {
    inserts.delete(orbit)
    const { input, node, around, out, awake, own } = insert
    const last = orbit.djfNode ?? orbit.summingNode
    if (own) orbit.getDjf = own
    try {
      last.connect(orbit.output)
      input.forEach((node) => last.disconnect(node))
    } catch (_) {} // Strudel let go of the orbit already
    awake.stop()
    ;[awake, node, around, out].forEach((node) => node.disconnect())
  }

  const see = (v: Controls, context: BaseAudioContext, start: number) => {
    if (context instanceof OfflineAudioContext) return // Strudel's export, which has no orbits that last
    const orbit = strudel.audioController()?.nodes[v.orbit ?? 1]
    if (!orbit) return
    let insert = inserts.get(orbit)
    const isOn = v.grains !== undefined
    if (!insert && (!isOn || !isReady(context))) return
    insert ??= add(orbit, context)
    const set = (name: string, value: number) => param(insert, name)?.setValueAtTime(value, start)
    insert.isStopped = false
    if (!isOn) {
      insert.since ??= start
      set('grains', 0)
      set('grainroom', 0)
      set('grainfreeze', 0)
      return
    }
    insert.since = null
    GRAIN_CONTROLS.forEach((name) => set(name, clampGrain(name, v[name])))
    Object.entries(grainClock()).forEach(([name, value]) => set(name, value))
  }
  rt.onCleanup(strudel.watchNotes(see))

  const timer = setInterval(() => {
    if (!inserts.size) return
    const orbits = new Set(Object.values(strudel.audioController()?.nodes ?? {}))
    const isPlaying = !!strudel.scheduler()
    inserts.forEach((insert, orbit) => {
      const now = insert.context.currentTime
      if (!orbits.has(orbit) || (insert.since !== null && now > insert.since + IDLE)) remove(orbit, insert)
      else if (!isPlaying && !insert.isStopped) {
        insert.isStopped = true
        // or they would go on forever
        for (const name of ['grainfreeze', 'grainfeedback'])
          param(insert, name)?.cancelScheduledValues(now).setValueAtTime(0, now)
      }
    })
  }, 100)

  const live = (name: GrainControl): LiveControl => ({
    scale: (value) => clampGrain(name, value),
    params: (orbit) => [param(inserts.get(orbit), name)],
    resets: () => true,
  })
  rt.onCleanup(
    extend('grains', {
      live: Object.fromEntries(GRAIN_CONTROLS.map((name) => [name, live(name)])),
      muted(orbit, isMuted, at) {
        const insert = inserts.get(strudel.audioController()?.nodes[orbit] as Strudel.Orbit)
        if (!insert || insert.isMuted === isMuted) return
        insert.isMuted = isMuted
        param(insert, 'open')?.setValueAtTime(isMuted ? 0 : 1, Math.max(at ?? 0, insert.context.currentTime))
      },
    }),
  )
  rt.onCleanup(() => {
    clearInterval(timer)
    if (rt.reinstalling) return
    inserts.forEach((insert, orbit) => remove(orbit, insert))
    Reflect.deleteProperty(globalThis, '__grains')
  })
}

declare global {
  var __grains: Map<Strudel.Orbit, Insert> | undefined
}
