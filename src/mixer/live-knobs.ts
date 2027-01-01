import type { FeatureContext } from '../feature'
import type { State } from './state'
import type { Mix } from './types'
import type { Quantize } from './quantize'
import * as strudel from '../shared/strudel'
import { isControls, type Controls } from '../shared/controls'
import { createAskAgain, type Read } from './ask-again'
import {
  ENVELOPE_TARGETS,
  lfoTargets,
  NOTE_TARGETS,
  orbitTargets,
  sampleSeconds,
  settingOf,
  STARTS,
  TOO_LITTLE_TO_HEAR,
  type Part,
} from './live-targets'
import type { Gating } from './audio'
import type { Buttons } from './buttons'
import { createDrawing } from './live-envelopes'

// Live knobs: a note that is already ringing follows the knobs it was started with.
//
// Superdough's bmod adds a bus to a parameter of a note. Each knob gets a bus that carries its
// value, and each note adds (bus - the value it started with), so the parameter equals the knob
// from start to end.
//
// When the code does something else with the knob, such as lpf(knob(...).mul(2)), the value depends on
// the note. Then the note gets a bus of its own, and the pattern is asked again when a knob moves.
//
// An envelope changes over time, so there the bus of a note plays the difference between the envelope it
// started with and the one the knobs give now (see live-envelopes.ts).
//
// Some settings belong to the orbit instead, such as djf. Notes share those, so what they add would
// pile up. There the parameter itself is moved, for as long as the last note took it from the knob.

const DRAG = 0.015 // seconds, time constant that smooths the steps of a drag
const LAND = 0.005 // faster for a quantized change, which has to be there on the boundary
const FADE_IN = 0.01 // seconds, for what a knob adds to a note
const UNIT = 0.3 // bmod divides its depth by this

export interface Source {
  read: Read
  scale: (v: number) => number
  node: ConstantSourceNode
  target: number // where its value is going
  redraw?: (mix: Mix, at?: number) => void // for an envelope, instead of the target
  note?: { made: number; connected: boolean } // it is for a single note, and goes when the note does
}
interface From {
  key: string // of the knob
  read: Read
  note?: boolean // the value is only that of one note
}
interface Modulator {
  see?: (handle: Strudel.SoundHandle) => void
}
type Modulators = Record<string, object> & { __ids: Set<string> }

// Which knob a control got its value from. Symbols, so that Strudel doesn't take them for controls.
const OWN = new Set([...Object.keys(NOTE_TARGETS), ...Object.values(ENVELOPE_TARGETS).flatMap((t) => t.controls)])
const marks: Record<string, symbol> = {}
const SPRINGS = new Set<string>() // those that send their button back
const markOf = (control: string): symbol | undefined => {
  if (!marks[control]) {
    const target = orbitTargets()[control]
    if (OWN.has(control) || target) marks[control] = Symbol(control)
    if (target?.springs) SPRINGS.add(control)
  }
  return marks[control]
}
const markIn = (v: Controls, control: string) => {
  const mark = markOf(control)
  return mark && (v as Record<symbol, From | undefined>)[mark]
}
// the knob behind a control of an event, unless something changed the control after the knob set it
const knobOf = (v: Controls, control: string, mix: Mix) => {
  const from = markIn(v, control)
  const value = v[control]
  return from && typeof value === 'number' && value === from.read(mix) ? { ...from, value } : null
}

export function createLiveKnobs({
  rt,
  M,
  quantize,
  audio,
  buttons,
}: {
  rt: FeatureContext
  M: State
  quantize: Quantize
  audio: Gating
  buttons: Pick<Buttons, 'spring'>
}) {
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
        const controls = Object.keys(result).filter((c) => result[c] === v)
        const symbols = controls.flatMap((c) => markOf(c) ?? [])
        if (controls.some((c) => SPRINGS.has(c))) buttons.spring(key)
        return Object.assign(result, Object.fromEntries(symbols.map((mark) => [mark, { key, read }])))
      })
    }
    return pat
  }

  // Superdough connects a modulator a few milliseconds after the note has started. If the knob moved since
  // the note was planned, that would be a step, and heard as a click. So fade in what it adds. Its depth is
  // held at 0 from when the note is planned, because at the connection itself a sample can still get through.
  const arriving = new WeakSet<AudioNode>() // what our sources go into, until superdough adds the depth
  const held = new WeakMap<AudioNode, number>() // depths that are still at 0, and what they were
  audio.onConnect((node, dest) => {
    if (dest instanceof AudioParam) strudel.watchLfo(node)
    if (arriving.delete(node) && dest instanceof GainNode) {
      held.set(dest, dest.gain.value)
      dest.gain.value = 0
    } else if (held.has(node) && node instanceof GainNode && dest instanceof AudioParam) {
      const { currentTime } = node.context
      node.gain.setValueAtTime(0, currentTime)
      node.gain.linearRampToValueAtTime(held.get(node)!, currentTime + FADE_IN)
      held.delete(node)
      strudel.freeLfo(dest)
    }
  })

  // a source that lets go of a note when the note does: superdough only disconnects its own end
  const createSource = (context: BaseAudioContext, offset: number, onConnect?: () => void, onRelease?: () => void) => {
    const node = new ConstantSourceNode(context, { offset })
    const connect = globalThis.__nativeConnect
    const disconnect = AudioNode.prototype.disconnect as (this: AudioNode, ...args: unknown[]) => void
    node.connect = ((dest: AudioNode) => {
      arriving.add(dest)
      connect.call(node, dest)
      onConnect?.()
      dest.disconnect = (...args: unknown[]) => {
        delete (dest as Partial<AudioNode>).disconnect
        try {
          disconnect.call(node, dest)
        } catch (e) {} // a reset of superdough, as when you open another pattern, did it already
        disconnect.apply(dest, args)
        onRelease?.()
      }
      return dest
    }) as AudioNode['connect']
    node.start()
    return node
  }

  const drop = (bus: string) => {
    sources.get(bus)?.node.stop()
    sources.delete(bus)
    Reflect.deleteProperty(strudel.audioController()?.buses ?? {}, bus)
  }

  // the bus of a knob, for a control. Undefined without superdough's buses: then nothing is live.
  const busFor = (name: string, scale: Source['scale'], { key, read, note }: From) => {
    const ctrl = strudel.audioController()
    if (!ctrl?.buses) return
    const bus = 'knob:' + name + ':' + key
    let source = sources.get(bus)
    if (source?.node.context !== ctrl.audioContext) {
      const target = scale(read(M.live))
      const one = note ? { made: ctrl.audioContext.currentTime, connected: false } : undefined
      const node = createSource(
        ctrl.audioContext,
        target,
        one && (() => (one.connected = true)),
        one && (() => drop(bus)),
      )
      sources.set(bus, (source = { read, scale, target, node, note: one }))
    }
    source.read = read // the code may have changed the range
    source.scale = scale
    ctrl.buses[bus] = source.node // again, because a reset of superdough drops them
    return bus
  }

  // let bmod find some nodes of a note by a name of ours
  const nameNodes = (handle: Strudel.SoundHandle, name: string, nodes: (AudioNode | undefined)[]) => {
    handle.nodes = { ...handle.nodes, [name]: nodes.filter((node) => node) }
  }

  // the bus of an envelope of a note, silent for as long as no knob moves it
  const envelopeBus = (name: string, v: Controls, reads: [string, Read][], note: Note) => {
    const ctrl = strudel.audioController()
    if (!ctrl?.buses || note.begin === undefined) return
    const { curve, part, add = (now: number, before: number) => now - before } = ENVELOPE_TARGETS[name]
    const context = ctrl.audioContext
    const bus = 'knob:' + name + ':' + note.key
    const one = { made: context.currentTime, connected: false }
    const node = createSource(
      context,
      0,
      () => (one.connected = true),
      () => drop(bus),
    )
    const draw = createDrawing(node.offset, note.begin)
    let seconds = note.seconds
    let last = reads.map(([control]) => v[control])
    const redraw = (mix: Mix, at?: number) => {
      const values = reads.map(([, read]) => read(mix))
      if (values.every((value, i) => value === last[i])) return
      last = values
      const before = curve(v, seconds, v)
      const now = curve({ ...v, ...Object.fromEntries(reads.map(([c], i) => [c, values[i]])) }, seconds, v)
      const difference = {
        at: (t: number) => add(now.at(t), before.at(t), v),
        corners: [...now.corners, ...before.corners],
      }
      draw(difference, context.currentTime, at)
    }
    sources.set(bus, { read: () => 0, scale: () => 0, target: 0, node, note: one, redraw })
    ctrl.buses[bus] = node
    redraw(M.live)
    if (!part) return { bus }
    // once superdough has made the note: name the part that the envelope is on
    const see = (handle: Strudel.SoundHandle) => {
      const node = part(handle, v, audio.links)
      nameNodes(handle, ENVELOPE_TARGETS[name].as, [node instanceof GainNode ? node : undefined])
      seconds = sampleSeconds(v, handle) ?? seconds
    }
    return { bus, see }
  }

  // sounds whose notes have such parts
  const unwatch: (() => void)[] = []
  const watch = (v: Controls) => {
    const name = String(v.s ?? 'triangle')
    const undo = strudel.watchSound(v.bank ? v.bank + '_' + name : name, 'live knobs', (value, handle) => {
      const { bmod } = value as Controls
      Object.values((bmod ?? {}) as Record<string, Modulator>).forEach((m) => m.see?.(handle))
    })
    if (undo) unwatch.push(undo)
  }
  rt.onCleanup(() => unwatch.forEach((undo) => undo()))

  // an effect that is behind a knob is there from the start, also when the knob is at 0
  const start = (v: Controls, find: Find): Controls => {
    const starts = Object.entries(STARTS).filter(
      ([control, { ready, unless }]) => v[control] === 0 && ready(v) && find(control) && !unless?.some(find),
    )
    return starts.length ? { ...v, ...Object.fromEntries(starts.map(([c]) => [c, TOO_LITTLE_TO_HEAR])) } : v
  }

  interface Note {
    key: string
    begin?: number // audio time
    seconds: number // how long it is held
  }
  type Find = (control: string) => (From & { value: number }) | null
  const modulate = (v: Controls, find: Find, note: Note) => {
    const modulators: Record<string, object> = {}
    const done = new Set<string>()
    for (const [name, { controls, as, ready }] of Object.entries(ENVELOPE_TARGETS)) {
      if (!ready(v)) continue
      const reads = controls.flatMap((control): [string, Read][] => {
        const from = find(control)
        return from ? [[control, from.read]] : []
      })
      const envelope = reads.length && envelopeBus(name, v, reads, note)
      if (!envelope) continue
      if (envelope.see) watch(v)
      modulators['knob_' + name] = { control: as, ...envelope, dc: 0, depthabs: UNIT }
      reads.forEach(([control]) => done.add(control))
    }
    for (const [control, targets] of Object.entries(NOTE_TARGETS)) {
      const from = done.has(control) ? null : find(control)
      if (!from) continue
      const variants = [targets].flat()
      const i = variants.findIndex(({ ready }) => ready?.(v) ?? true)
      if (i < 0) continue
      const { scale, as = control, times, parts } = variants[i]
      const bus = busFor(control + (i || ''), scale, from)
      if (!bus) return v
      const all: Part[] = parts?.(v) ?? [{ as, times: times?.(v) ?? 1 }]
      if (all.some(({ find }) => find)) watch(v)
      all.forEach(({ as, times, find }, n) => {
        const see = find && ((handle: Strudel.SoundHandle) => nameNodes(handle, as, find(handle, audio.links)))
        const modulator = { control: as, bus, dc: -scale(from.value), depthabs: UNIT * times, ...(see && { see }) }
        modulators['knob_' + control + (n || '')] = modulator
      })
    }
    for (const { name, as, setting, times } of lfoTargets(v)) {
      const from = find(name)
      const bus = from && busFor(name, (x) => x, from)
      if (!bus) continue
      modulators['knob_' + name] = { control: as, subControl: setting, bus, dc: -from.value, depthabs: UNIT * times }
    }
    const added = Object.keys(modulators)
    if (!added.length) return v
    const own = v.bmod as Modulators | undefined // the code can use bmod too
    return { ...v, bmod: { ...own, ...modulators, __ids: new Set([...(own?.__ids ?? []), ...added]) } }
  }

  // the settings of orbits that follow a knob. `last` is the value of the knob, as of the last sync.
  const following = new Map<string, { orbit: number; control: string; read: Read; last: number }>()
  // Notes of a chord can have different values, calculated from one knob. Those can't follow it together.
  const chords = new Map<string, { begin: number; value: unknown; differ: boolean }>()
  const differs = (id: string, begin: number, value: unknown, starts: boolean) => {
    const chord = chords.get(id)
    if (!starts) return !!chord?.differ // the rest of a long note, which comes again with every query
    if (chord?.begin !== begin) chords.set(id, { begin, value, differ: false })
    else if (chord.value !== value) chord.differ = true
    return chords.get(id)!.differ
  }
  const follow = (v: Controls, find: Find, begin: number, starts: boolean) => {
    if (v.orbit === undefined) return
    for (const [control, { ready, each, resets }] of Object.entries(orbitTargets())) {
      const id = v.orbit + ':' + control
      if (each?.(v) && differs(id, begin, v[control], starts)) {
        following.delete(id)
        continue
      }
      const from = ready?.(v) === false ? null : find(control)
      if (from) {
        const last = (from.note ? undefined : following.get(id)?.last) ?? from.read(M.live)
        following.set(id, { orbit: v.orbit, control, read: from.read, last })
      } else if (v[control] !== undefined || resets?.(v)) {
        following.delete(id) // another note set it, if only to the default
      }
    }
  }

  // For the pattern the scheduler plays, so that nothing can change a control after this
  const askAgain = createAskAgain({ M, quantize })
  let notes = 0
  const apply = (pat: Pattern): Pattern => {
    askAgain.start(pat)
    return pat.withHaps((haps, state) => {
      const { controls } = state
      if (!controls?.cyclist) return haps
      const again = askAgain.about(pat, haps, state)
      return haps.map((h) => {
        const v = h.value
        if (!h.whole || !isControls(v)) return h
        const mix = quantize.mixAt(h.whole.begin, controls)
        const key = 'note' + notes++
        const find: Find = (control) => {
          // the rest of a long note reads the knob again, which moves during a morph
          const direct = knobOf(v, control, mix) ?? knobOf(v, control, quantize.mixAt(h.part.begin, controls))
          if (direct) return direct
          const value = settingOf(v, control)
          const read = typeof value === 'number' && again(h, control)
          return read ? { key, read, value, note: true } : null
        }
        const started = start(v, find)
        const starts = +h.part.begin === +h.whole.begin
        follow(started, find, h.whole.begin.valueOf(), starts)
        // The rest of a long note comes again with every query, but it isn't played again. Giving it envelopes
        // each time would pile up hundreds of them, all to be redrawn when a knob moves.
        if (!starts && !h.context?.processParts) return h.withValue(() => started)
        const early = v.stretch === undefined ? 0 : 0.04 // superdough makes up for the latency of stretch
        const begin = strudel.startOf(h.whole.begin.valueOf())
        const note = {
          key,
          begin: begin === undefined ? undefined : begin - early,
          seconds: h.duration.valueOf() / strudel.cps(),
        }
        return h.withValue(() => modulate(started, find, note))
      })
    })
  }

  const glide = (param: AudioParam, target: number, now: number, at?: number) => {
    param.cancelScheduledValues(now)
    param.setTargetAtTime(target, Math.max(now, at ?? 0), at === undefined ? DRAG : LAND)
  }
  // `at` is the audio time of a quantized change, which is still to come
  const sync = (at?: number) => {
    const ctrl = strudel.audioController()
    sources.forEach((s, bus) => {
      // a note that was never played, such as one that came too late
      if (s.note && !s.note.connected && s.node.context.currentTime > s.note.made + 5) return drop(bus)
      if (ctrl?.buses && !ctrl.buses[bus]) ctrl.buses[bus] = s.node // superdough was reset
      if (s.redraw) return s.redraw(M.live, at)
      const target = s.scale(s.read(M.live))
      if (target === s.target) return
      s.target = target
      glide(s.node.offset, target, s.node.context.currentTime, at)
    })
    following.forEach((f) => {
      const value = f.read(M.live)
      if (value === f.last) return
      f.last = value
      const target = orbitTargets()[f.control]
      const orbit = ctrl?.nodes[f.orbit]
      if (!orbit || !target) return
      target.params(orbit, f.orbit).forEach((param) => {
        const [to, now] = [target.scale(value), ctrl.audioContext.currentTime]
        if (param && target.jumps) param.cancelScheduledValues(now).setValueAtTime(to, Math.max(now, at ?? 0))
        else if (param) glide(param, to, now, at)
      })
    })
  }
  const timer = setInterval(() => sync(), 15)
  quantize.onLand((time) => sync(time - 4 * LAND))
  rt.onCleanup(strudel.nameWorkletParams())
  rt.onCleanup(() => clearInterval(timer))

  // the name of the knob that a control got its value from
  const nameOf = (v: Controls, control: string) => markIn(v, control)?.key
  return { mark, apply, nameOf }
}

export type LiveKnobs = ReturnType<typeof createLiveKnobs>
