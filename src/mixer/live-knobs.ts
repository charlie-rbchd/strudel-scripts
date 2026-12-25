import type { FeatureContext } from '../feature'
import type { State } from './state'
import type { Mix } from './types'
import type { Quantize } from './quantize'
import * as strudel from './strudel'
import { isControls, type Controls } from './controls'

// PROTOTYPE. Live knobs: a note that is already ringing follows the knobs it was started with.
//
// Superdough's bmod adds a bus to a parameter of a note. Each knob gets a bus that carries its
// value, and each note adds (bus - the value it started with), so the parameter equals the knob
// from start to end. This only works when the knob's value reaches the control unchanged:
// lpf(knob(...)) is live, lpf(knob(...).mul(2)) keeps changing at the next event.

const DRAG = 0.015 // seconds, time constant that smooths the steps of a drag
const LAND = 0.005 // faster for a quantized change, which has to be there on the boundary
const UNIT = 0.3 // bmod divides its depth by this

type Read = (mix: Mix) => number
export interface Source {
  read: Read
  scale: (v: number) => number
  node: ConstantSourceNode
  target: number // where its value is going
}
type Modulators = Record<string, object> & { __ids: Set<string> }

const same = (v: number) => v
const curved = (v: number) => globalThis.applyGainCurve?.(v) ?? v
// how superdough turns a control into the value of an audio parameter, and what has to be there for it
const TARGETS: Record<string, { scale: (v: number) => number; ready?: (v: Controls) => boolean }> = {
  cutoff: { scale: same },
  resonance: { scale: same, ready: (v) => v.cutoff !== undefined && !isLadder(v.ftype) },
  hcutoff: { scale: same },
  hresonance: { scale: same, ready: (v) => v.hcutoff !== undefined },
  bandf: { scale: same },
  bandq: { scale: same, ready: (v) => v.bandf !== undefined },
  gain: { scale: curved },
  postgain: { scale: curved },
  pan: { scale: (v) => 2 * v - 1 },
  // without any, the note has no send to change
  room: { scale: same, ready: (v) => Number(v.room) > 0 },
  delay: { scale: curved, ready: (v) => Number(v.delay) > 0 && v.delaytime !== 0 && v.delayfeedback !== 0 },
}
// its resonance has another name, which bmod trips over
const isLadder = (ftype: unknown) => ftype === 'ladder' || (typeof ftype === 'number' && Math.floor(ftype) % 3 === 1)

// Which knob a control got its value from. Symbols, so that Strudel doesn't take them for controls.
const markOf = Object.fromEntries(Object.keys(TARGETS).map((c) => [c, Symbol(c)]))
type Marked = Controls & Record<symbol, { key: string; read: Read } | undefined>

export function createLiveKnobs({ rt, M, quantize }: { rt: FeatureContext; M: State; quantize: Quantize }) {
  // survives re-evaluation, since notes that ring are still connected to it
  const sources = (globalThis.__mixerKnobSources ??= new Map<string, Source>())

  // Strudel's controls call withValue on the pattern they are given, to turn v into { cutoff: v }.
  // That is where a knob finds out which control it is for. Anything else gives an ordinary pattern.
  const mark = (pat: Pattern, key: string, read: Read): Pattern => {
    const withValue = pat.withValue
    pat.withValue = function (this: Pattern, fn: (v: unknown) => unknown) {
      return withValue.call(this, (v) => {
        const result = fn(v)
        if (!isControls(result)) return result
        const marks = Object.keys(result).filter((c) => markOf[c] && result[c] === v)
        return Object.assign(result, Object.fromEntries(marks.map((c) => [markOf[c], { key, read }])))
      })
    }
    return pat
  }

  // a source that lets go of a note when the note does: superdough only disconnects its own end
  const createSource = (context: BaseAudioContext, offset: number) => {
    const node = new ConstantSourceNode(context, { offset })
    const connect = globalThis.__nativeConnect
    const disconnect = AudioNode.prototype.disconnect as (this: AudioNode, ...args: unknown[]) => void
    node.connect = ((dest: AudioNode) => {
      connect.call(node, dest)
      dest.disconnect = (...args: unknown[]) => {
        delete (dest as Partial<AudioNode>).disconnect
        disconnect.call(node, dest)
        disconnect.apply(dest, args)
      }
      return dest
    }) as AudioNode['connect']
    node.start()
    return node
  }

  // the bus of a knob, for a control. Undefined without superdough's buses: then nothing is live.
  const busFor = (control: string, key: string, read: Read) => {
    const ctrl = strudel.audioController()
    if (!ctrl?.buses) return
    const bus = 'knob:' + control + ':' + key
    const { scale } = TARGETS[control]
    let source = sources.get(bus)
    if (source?.node.context !== ctrl.audioContext) {
      const target = scale(read(M.live))
      sources.set(bus, (source = { read, scale, target, node: createSource(ctrl.audioContext, target) }))
    }
    source.read = read // the code may have changed the range
    source.scale = scale
    ctrl.buses[bus] = source.node // again, because a reset of superdough drops them
    return bus
  }

  const apply = (pat: Pattern): Pattern =>
    pat.withValue((v) => {
      if (!isControls(v)) return v
      const mix = quantize.mixAt()
      const modulators: Record<string, object> = {}
      for (const [control, { scale, ready }] of Object.entries(TARGETS)) {
        const from = (v as Marked)[markOf[control] as unknown as string] as { key: string; read: Read } | undefined
        const value = v[control]
        // something may have changed the control after the knob set it
        if (!from || typeof value !== 'number' || value !== from.read(mix) || ready?.(v) === false) continue
        const bus = busFor(control, from.key, from.read)
        if (!bus) continue
        const velocity = control === 'gain' ? curved(Number(v.velocity ?? 1)) : 1
        modulators['knob_' + control] = { control, bus, dc: -scale(value), depthabs: UNIT * velocity }
      }
      const added = Object.keys(modulators)
      if (!added.length) return v
      const own = v.bmod as Modulators | undefined // the code can use bmod too
      return { ...v, bmod: { ...own, ...modulators, __ids: new Set([...(own?.__ids ?? []), ...added]) } }
    })

  const sync = (at?: number) => {
    const buses = strudel.audioController()?.buses
    sources.forEach((s, bus) => {
      if (buses && !buses[bus]) buses[bus] = s.node // superdough was reset
      const target = s.scale(s.read(M.live))
      if (target === s.target) return
      s.target = target
      const now = s.node.context.currentTime
      s.node.offset.cancelScheduledValues(now)
      s.node.offset.setTargetAtTime(target, Math.max(now, at ?? 0), at === undefined ? DRAG : LAND)
    })
  }
  const timer = setInterval(sync, 15)
  quantize.onLand((time) => sync(time - 4 * LAND))
  rt.onCleanup(() => clearInterval(timer))

  return { mark, apply }
}

export type LiveKnobs = ReturnType<typeof createLiveKnobs>
