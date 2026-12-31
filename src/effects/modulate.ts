import type { Controls } from '../shared/controls'
import * as strudel from '../shared/strudel'

// lfo(), env() and bmod() on the settings of the running effects. Strudel makes one for each note, on the effects of
// that note. These effects are on a whole track, so here one goes on from note to note, and the latest note sets it.

const SAME = 0.001 // seconds: notes this close start together
const FADE = 0.005 // seconds, from one modulator to the next
const SMOOTH = 0.005 // seconds, time constant for a setting that changes
const BUS_UNIT = 0.3 // bmod divides its depth by this
const ENDLESS = 1e9

type Settings = Record<string, unknown>
type Group = Record<string, Settings> & { __ids?: Set<string | number> }
const TYPES = ['lfo', 'env', 'bmod'] as const
export type ModulatorType = (typeof TYPES)[number]
export interface Modulation {
  type: ModulatorType
  name: string // as others know it by, such as lfo_0
  settings: Settings
  param?: string // of another modulator, when it is on that
  by: Modulation[] // those that are on this one
}

const num = (value: unknown, otherwise: number) => {
  const given = Number(value ?? otherwise)
  return Number.isFinite(given) ? given : otherwise
}

// the parameters that others can be on, by the setting. Strudel has no others for env, and none for bmod.
const PARAMS: Record<ModulatorType, Record<string, string | undefined>> = {
  lfo: {
    '': 'frequency',
    rate: 'frequency',
    sync: 'frequency',
    depth: 'depth',
    depthabs: 'depth',
    skew: 'skew',
    curve: 'curve',
    dcoffset: 'dcoffset',
  },
  env: { '': 'depth', depth: 'depth', depthabs: 'depth' },
  bmod: {},
}

// The modulators of a note that are on these controls, by control, with those that are on them in turn. `rest` is what
// is left for Strudel, which tells about those that it doesn't know.
export function takeModulations(
  v: Controls,
  isOurs: (control: string) => boolean,
  types: readonly ModulatorType[] = TYPES,
) {
  const all = types.flatMap((type) => {
    const group = v[type] as Group | undefined
    return [...(group?.__ids ?? [])].map((id) => ({ type, id, name: `${type}_${id}`, settings: group![id] }))
  })
  const taken = new Set<string>()
  const take = ({ type, name, settings }: (typeof all)[number], param?: string): Modulation => {
    taken.add(name)
    const by = all.flatMap((other) => {
      const param = PARAMS[type][String(other.settings.subControl ?? '')]
      return other.settings.control === name && param && !taken.has(other.name) ? [take(other, param)] : []
    })
    return { type, name, settings, param, by }
  }
  const on = new Map<string, Modulation[]>()
  for (const modulator of all) {
    const control = String(modulator.settings.control)
    if (isOurs(control)) on.set(control, [...(on.get(control) ?? []), take(modulator)])
  }
  const rest: Partial<Record<ModulatorType, Group>> = {}
  for (const type of types) {
    const [own, left] = [all, all.filter(({ name }) => !taken.has(name))].map((x) => x.filter((y) => y.type === type))
    if (left.length === own.length) continue // as it was
    rest[type] = left.length
      ? ({ ...(v[type] as Group), __ids: new Set(left.map(({ id }) => id)) } as Group)
      : undefined
  }
  return { on, rest }
}

// An envelope from 0 to 1, and to 0 again. As with Strudel's, the attack and the decay are always whole.
const CORNERS = 65
export function envelopeOf(settings: Settings, held: number) {
  const time = (value: unknown, otherwise: number) => Math.max(0, num(value, otherwise))
  const [attack, decay] = [time(settings.attack, 0.005), time(settings.decay, 0.14)]
  const sustain = Math.min(1, time(settings.sustain, 0))
  const stage = (at: number, seconds: number, from: number, to: number, curve: unknown) => {
    const bend = Math.min(1, Math.max(-1, num(curve, 0)))
    const warp = (x: number) => (bend > 0 ? 1 - (1 - x) ** (1 + 8 * bend) : x ** (1 - 8 * bend))
    const values = Float32Array.from({ length: CORNERS }, (_, i) => from + (to - from) * warp(i / (CORNERS - 1)))
    return { at, seconds, values }
  }
  return [
    stage(0, attack, 0, 1, settings.acurve),
    stage(attack, decay, 1, sustain, settings.dcurve),
    stage(Math.max(attack + decay, held), time(settings.release, 0.1), sustain, 0, settings.rcurve),
  ]
}

// --- the three kinds

interface Plan {
  is: unknown[] // what it is made with. When that changes, it takes a new one.
  values: Record<string, number> // its other settings, by parameter
  isPerNote?: boolean // starts again with each note
}
interface Source {
  out: AudioNode
  gate: GainNode
  params: Record<string, AudioParam | undefined>
  end?(at: number): void
  remove(): void
}
interface Kind {
  plan(modulation: Modulation, value: number): Plan // `value` is that of the parameter it is on
  make(context: BaseAudioContext, modulation: Modulation, plan: Plan, at: number, held: number): Source
}

const depthOf = ({ depth, depthabs }: Settings, value: number) =>
  depthabs != null ? num(depthabs, 0) : num(depth, 1) * (value || 1)

const SHAPES: Record<string, number | undefined> = { tri: 0, triangle: 0, sine: 1, ramp: 2, saw: 3, square: 4 }
// Looking up its name makes the next LFO a random one (see random-lfo.ts), so this has to be right before
const shapeOf = (shape: unknown) => (typeof shape === 'number' ? shape % 5 : (SHAPES[String(shape ?? 'tri')] ?? 0))
const lfo: Kind = {
  plan({ settings, by }, value) {
    const { rate, sync, shape, phaseoffset, retrig } = settings
    const frequency = sync !== undefined ? num(sync, 1) * strudel.cps() : num(rate, 1)
    const depth = depthOf(settings, value)
    const dcoffset = num(settings.dcoffset, -0.5)
    const ends = [dcoffset * depth, (dcoffset + 1) * depth].sort((a, b) => a - b)
    const [min, max] = by.some(({ param }) => param === 'depth' || param === 'dcoffset') ? [-ENDLESS, ENDLESS] : ends
    return {
      // one in cycles stays with those, and one in Hz goes on from where it was
      is: [shape, phaseoffset, sync !== undefined && frequency],
      values: { frequency, depth, dcoffset, skew: num(settings.skew, 0.5), curve: num(settings.curve, 1), min, max },
      isPerNote: num(retrig, 0) > 0.5,
    }
  },
  make(context, { settings }, { values, isPerNote }, at) {
    const parameterData = {
      ...values,
      begin: at,
      end: ENDLESS,
      time: isPerNote ? 0 : at - (strudel.startOf(0) ?? at),
      phaseoffset: num(settings.phaseoffset, 0),
      shape: shapeOf(settings.shape),
    }
    const node = new AudioWorkletNode(context, 'lfo-processor', { parameterData })
    const gate = new GainNode(context, { gain: 0 })
    node.connect(gate)
    const params = Object.fromEntries(node.parameters) as Source['params']
    return {
      out: gate,
      gate,
      params,
      end: (at) => params.end?.setValueAtTime(0, at), // while it is still connected, or it would never end
      remove: () => node.disconnect(),
    }
  },
}

const env: Kind = {
  plan: ({ settings }, value) => ({ is: [], values: { depth: depthOf(settings, value) }, isPerNote: true }),
  make(context, { settings }, { values }, at, held) {
    const node = new ConstantSourceNode(context, { offset: 0 })
    const [gate, depth] = [new GainNode(context, { gain: 0 }), new GainNode(context, { gain: values.depth })]
    let end = at
    for (const stage of envelopeOf(settings, held)) {
      const start = at + stage.at
      end = start + stage.seconds
      if (stage.seconds > 0.001) node.offset.setValueCurveAtTime(stage.values, start, stage.seconds - 1e-4)
      else node.offset.setValueAtTime(stage.values[CORNERS - 1], start)
    }
    node.connect(gate).connect(depth)
    node.start()
    node.stop(end + 0.01)
    return { out: depth, gate, params: { depth: depth.gain }, remove: () => node.disconnect() }
  },
}

const bmod: Kind = {
  plan: ({ settings }, value) => ({
    is: [settings.bus],
    values: { depth: depthOf(settings, value) / BUS_UNIT, dc: num(settings.dc, 0) },
  }),
  make(context, { settings }, { values }, at) {
    const bus = strudel.audioController()?.getBus?.(settings.bus as string)
    const dc = new ConstantSourceNode(context, { offset: values.dc })
    // in this order, as the mixer fades in what it finds between a bus and a parameter
    const [gate, depth] = [
      new GainNode(context, { gain: 0, channelCount: 1, channelCountMode: 'explicit' }),
      new GainNode(context, { gain: values.depth }),
    ]
    bus?.connect(gate)
    dc.connect(gate)
    gate.connect(depth)
    dc.start(at)
    const remove = () => {
      dc.stop()
      dc.disconnect()
      try {
        bus?.disconnect(gate)
      } catch (_) {} // Strudel let go of the bus already
    }
    return { out: depth, gate, params: { depth: depth.gain, dc: dc.offset }, remove }
  },
}
const KINDS: Record<ModulatorType, Kind> = { lfo, env, bmod }

// --- those that run

interface Running {
  name: string
  target: AudioParam
  source: Source
  plan: Plan
  start: number
  over?: number // when it is silent
}

// the modulators of an effect
export function createModulators(context: BaseAudioContext) {
  let all: Running[] = []
  const end = (running: Running, at: number) => {
    const { source, start } = running
    const { gain } = source.gate
    const from = Math.max(at, context.currentTime)
    gain.cancelScheduledValues(from)
    if (from <= start + SAME) gain.setValueAtTime(0, from)
    else gain.setValueAtTime(1, from).linearRampToValueAtTime(0, from + FADE)
    running.over = from + FADE
    source.end?.(running.over)
    const params = Object.values(source.params)
    all.filter(({ target, over }) => over === undefined && params.includes(target)).forEach((on) => end(on, from))
  }
  const drop = ({ source }: Running) => {
    source.remove()
    source.gate.disconnect()
    source.out.disconnect()
  }
  const tidy = () => {
    const isOver = ({ over = Infinity }: Running) => context.currentTime > over + 0.1
    all.filter(isOver).forEach(drop)
    all = all.filter((running) => !isOver(running))
  }
  // `value` is that of the parameter itself. `end` is when the note is over, for what starts with each note.
  const set = (target: AudioParam, value: number, wanted: Modulation[], start: number, noteEnd?: number) => {
    const at = Math.max(start, context.currentTime)
    const now = all.filter((running) => running.target === target && running.over === undefined)
    now.filter(({ name }) => !wanted.some((modulation) => modulation.name === name)).forEach((gone) => end(gone, at))
    for (const modulation of wanted) {
      const { name, type, by } = modulation
      const plan = KINDS[type].plan(modulation, value)
      let running = now.find((running) => running.name === name)
      const isAgain = plan.isPerNote && noteEnd !== undefined && running && at > running.start + SAME
      if (running && (isAgain || running.plan.is.some((value, i) => value !== plan.is[i]))) {
        end(running, at)
        running = undefined
      }
      if (!running) {
        const source = KINDS[type].make(context, modulation, plan, at, Math.max(0, (noteEnd ?? at) - at))
        source.gate.gain.setValueAtTime(0, at).linearRampToValueAtTime(1, at + FADE)
        source.out.connect(target)
        running = { name, target, source, plan, start: at }
        all.push(running)
      }
      const { source, plan: last } = running
      for (const [param, value] of Object.entries(plan.values)) {
        const to = source.params[param]
        if (!to) continue
        if (value !== last.values[param]) to.setTargetAtTime(value, at, SMOOTH)
        const others = by.filter((other) => other.param === param)
        set(to, value, others, start, noteEnd)
      }
      running.plan = plan
    }
  }
  return {
    set,
    tidy,
    remove() {
      all.forEach((running) => {
        if (running.over === undefined) end(running, 0)
      })
      all.forEach(drop)
      all = []
    },
  }
}
export type Modulators = ReturnType<typeof createModulators>
