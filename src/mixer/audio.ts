import type { FeatureContext } from '../feature'
import type { State } from './state'
import type { Mutes } from './mutes'
import type { Evaluation } from './evaluation'
import type { Quantize } from './quantize'
import * as strudel from '../shared/strudel'
import { extensions } from '../shared/extensions'
import { isControls, type Controls } from '../shared/controls'

// a gain node of ours, in front of an input of an orbit
export interface Gate {
  orbit: number
  dry: boolean // the orbit's dry input, or else its reverb or delay
  gate: GainNode
  g: number // where its gain is going
}

export type Connect = (this: AudioNode, dest: AudioNode | AudioParam, ...rest: number[]) => AudioNode | void

// how the nodes of a note are connected
export interface Links {
  inputOf: (node?: AudioNode) => AudioNode | undefined
  inputsOf: (param: AudioParam, count: number) => AudioNode[]
}

// Audio: per-track orbits, and gates on each orbit's dry and send inputs
export function createAudio({
  rt,
  M,
  mutes,
  evaluation,
  quantize,
}: {
  rt: FeatureContext
  M: State
  mutes: Mutes
  evaluation: Evaluation
  quantize: Quantize
}) {
  const { isMuted } = mutes
  const RAMP = 0.005 // seconds, time constant for mute fades
  const LEAD = 4 * RAMP // a quantized change fades just before its boundary, so the first note is whole
  const SOLO_RAMP = 0.03 // softer fade while a solo is active
  const orbitsOf = (globalThis.__mixerOrbitsOf ??= new Map()) // track key -> orbits its events use
  const users = (globalThis.__mixerUsers ??= new Map()) // orbit -> track keys seen on it
  const gates = (globalThis.__mixerGates ??= new Map()) // by the input they are in front of. survives re-evaluation, so gates never pile up
  const nativeConnect = (globalThis.__nativeConnect ??= AudioNode.prototype.connect as Connect)

  const tracksOn = (o: number) => [...(users.get(o) ?? [])]

  // lowest free number first, so the pool stays compact. Not one that the code uses itself.
  const orbitFor = (key: string): number => {
    if (M.orbitOf[key] !== undefined) return M.orbitOf[key]
    const free = M.freeOrbits.findIndex((o) => !tracksOn(o).length)
    if (free >= 0) return (M.orbitOf[key] = M.freeOrbits.splice(free, 1)[0])
    while (tracksOn(M.nextOrbit).length) M.freeOrbits.push(M.nextOrbit++) // for when the code no longer does
    return (M.orbitOf[key] = M.nextOrbit++)
  }

  const forget = (key: string) => {
    orbitsOf.get(key)?.forEach((o) => users.get(o)?.delete(key))
    orbitsOf.delete(key)
  }
  const releaseOrbit = (key: string) => {
    const o = M.orbitOf[key]
    if (o === undefined) return
    forget(key) // drop it from orbitsOf/users first
    if (users.get(o)?.size) return // something else still uses it, so keep the mapping
    delete M.orbitOf[key]
    M.freeOrbits.push(o)
    M.freeOrbits.sort((a, b) => a - b)
  }
  // a track was heard on an orbit
  const uses = (key: string, o: number) => {
    if (o !== M.orbitOf[key]) {
      // the code chose it: a track that got it automatically makes room, from its next note
      const owner = Object.keys(M.orbitOf).find((k) => M.orbitOf[k] === o)
      if (owner) {
        delete M.orbitOf[owner]
        M.freeOrbits.push(o)
        M.freeOrbits.sort((a, b) => a - b)
      }
    }
    if (!orbitsOf.has(key)) orbitsOf.set(key, new Set())
    orbitsOf.get(key)!.add(o)
    if (!users.has(o)) users.set(o, new Set())
    users.get(o)!.add(key)
  }

  // which track an event is from. A symbol, so that Strudel doesn't take it for a control.
  const TRACK = Symbol('track')
  const trackOf = (v: Controls) => (v as Record<symbol, string | undefined>)[TRACK]

  // auto-assign an orbit unless the pattern set one
  const tag = (pat: Pattern, key: string): Pattern =>
    pat.withValue((v) => {
      if (!isControls(v)) return v
      return { ...v, orbit: v.orbit ?? orbitFor(key), [TRACK]: key }
    })

  let ctrl: Strudel.AudioController | undefined // superdough's audio controller, as of the last sync
  const refreshGates = () => {
    ctrl = strudel.audioController()
    if (!ctrl) return
    for (const [o, n] of Object.entries(ctrl.nodes)) {
      for (const node of [n.summingNode, n.reverbNode, n.delayNode]) {
        if (node && !gates.has(node)) {
          const g = node.context.createGain()
          nativeConnect.call(g, node)
          gates.set(node, { orbit: +o, dry: node === n.summingNode, gate: g, g: 1 })
        }
      }
    }
  }

  // true once an orbit's dry gate exists, so its gain alone can silence the track
  const dryReady = (o: number) => [...gates.values()].some((e) => e.orbit === o && e.dry && e.gate)
  // true once every orbit this track uses has its gates in place
  const covered = (key: string) => {
    const os = orbitsOf.get(key)
    return !!os && os.size > 0 && [...os].every(dryReady)
  }

  // the orbit that has this node as an input, if any
  const orbitWith = (node: AudioNode) =>
    Object.values(ctrl?.nodes ?? {}).find(
      (n) => n.summingNode === node || n.reverbNode === node || n.delayNode === node,
    )
  // a reverb or delay on its way out: it skips the dry gate, so tails ring out when a track is muted
  const isTail = (node: AudioNode, orbit: Strudel.Orbit) =>
    node === orbit.reverbNode || node === orbit.delayNode?.delayGain

  // what was last connected to a node, to find the parts of a note that superdough doesn't name
  const inputs = new WeakMap<AudioNode, AudioNode>()
  const inputOf = (node?: AudioNode) => node && inputs.get(node)
  // and to a parameter, in order. Superdough uses some nodes again, so only the latest count.
  const paramInputs = new WeakMap<AudioParam, AudioNode[]>()
  const inputsOf = (param: AudioParam, count: number) => (count ? (paramInputs.get(param) ?? []).slice(-count) : [])

  // before a node is connected to another node or to a parameter
  const connectFns: ((node: AudioNode, dest: AudioNode | AudioParam) => void)[] = []

  // reroute note -> orbit node connections through our own gain
  const connect: Connect = function (dest, ...rest) {
    connectFns.forEach((fn) => fn(this, dest))
    if (dest instanceof AudioParam) paramInputs.set(dest, [...(paramInputs.get(dest) ?? []).slice(-15), this])
    const node = dest as AudioNode // an AudioParam is never the input of an orbit
    const orbit = orbitWith(node)
    if (orbit && !gates.has(node)) refreshGates() // a new orbit: gate it before its first note gets in
    const e = gates.get(node)
    if (!e && node instanceof AudioNode) inputs.set(node, this)
    if (!e || (orbit && isTail(this, orbit))) return nativeConnect.call(this, dest, ...rest)
    nativeConnect.call(this, e.gate, ...rest)
    return node
  }
  AudioNode.prototype.connect = connect as AudioNode['connect']

  // an orbit is silent only when every track on it is muted
  const isSilent = (o: number) => tracksOn(o).length > 0 && tracksOn(o).every((k) => isMuted(k, M.live))

  // `at` is the audio time of a quantized change, which is still to come
  const syncOrbits = (at?: number) => {
    refreshGates()
    const s = M.live
    const hears = extensions().filter((x) => x.muted)
    const tc = s.soloed.size > 0 && at === undefined ? SOLO_RAMP : RAMP
    gates.forEach((e, node) => {
      const live = ctrl?.nodes?.[e.orbit]
      if (!live || (live.summingNode !== node && live.reverbNode !== node && live.delayNode !== node)) {
        return gates.delete(node) // orbit was rebuilt
      }
      if (!e.gate) return
      const keys = users.get(e.orbit)
      // no known track (deleted, or re-evaluated and not queried yet): notes may still be ringing,
      // so the gate stays as it is until a track uses the orbit again
      if (!keys?.size) return
      const g = isSilent(e.orbit) ? 0 : 1
      if (e.dry) hears.forEach((x) => x.muted!(e.orbit, !g, at))
      if (e.g !== g) {
        const now = ctrl!.audioContext.currentTime
        e.gate.gain.cancelScheduledValues(now) // a quantized change that isn't heard yet
        e.gate.gain.setTargetAtTime(g, Math.max(now, at ?? 0), tc)
        e.g = g
      }
    })
  }
  const timer = setInterval(syncOrbits, 15)
  quantize.onLand((time) => syncOrbits(time - LEAD))
  mutes.onChange(syncOrbits) // a momentary hold applies at once, not on the next tick
  rt.onCleanup(() => {
    clearInterval(timer)
    AudioNode.prototype.connect = nativeConnect as AudioNode['connect']
    if (!rt.reinstalling) {
      // a real teardown: leave nothing muted, and forget the gate nodes
      gates.forEach((e) => e.gate?.gain.setValueAtTime(1, e.gate.context.currentTime))
      gates.clear()
    }
  })

  // drop orbit bookkeeping for tracks that no longer exist
  evaluation.onSettled(() => {
    if (!M.tracks.length) return // evaluation threw or declared nothing: don't free everything
    ;[...orbitsOf.keys()].filter((k) => !M.tracks.includes(k)).forEach(forget)
    Object.keys(M.orbitOf)
      .filter((k) => !M.tracks.includes(k))
      .forEach(releaseOrbit)
  })

  return {
    isSilent,
    sync: () => syncOrbits(),
    gates,
    nativeConnect,
    links: { inputOf, inputsOf },
    onConnect: (fn: (typeof connectFns)[number]) => connectFns.push(fn),
    tag,
    trackOf,
    uses,
    tracksOn,
    orbitsFor: (key: string) => [...(orbitsOf.get(key) ?? [])],
    covered,
    forget,
  }
}

export type Gating = ReturnType<typeof createAudio>
