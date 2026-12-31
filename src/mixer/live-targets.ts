import type { Controls } from '../shared/controls'
import type { Links } from './audio'
import { extensions, type LiveControl } from '../shared/extensions'
import * as strudel from '../shared/strudel'
import {
  filterCurve,
  fmCurve,
  levelCurve,
  PLAIN_LEVEL,
  pitchCurve,
  SYNTH_LEVEL,
  tableCurve,
  type Curve,
} from './live-envelopes'

// Which controls a knob can change while a note is ringing, and how superdough turns each into the
// value of an audio parameter. Checked against the version of Strudel in scripts/strudel.mjs.
// The manual lists the controls that are missing here, and why.

type Scale = (v: number) => number

// A control with a parameter on every note
export interface NoteTarget {
  scale: Scale
  as?: string // the control bmod knows the parameter by, when it isn't the control itself
  times?: (v: Controls) => number // what else the note multiplies it with
  ready?: (v: Controls) => boolean // whether the note has the parameter. Without it, bmod logs errors or throws.
  parts?: (v: Controls) => Part[] // when it isn't a single parameter that superdough names, instead of `as` and `times`
}
export interface Part {
  as: string
  times: number
  find?: (handle: Strudel.SoundHandle, links: Links) => (AudioNode | undefined)[] // when superdough doesn't name it
}
// Controls that shape an envelope. They only make sense together: what changes is the envelope as a whole.
export interface EnvelopeTarget {
  controls: string[]
  as: string
  ready: (v: Controls) => boolean // whether the note has the envelope
  curve: (v: Controls, seconds: number, before: Controls) => Curve // seconds is how long the note is held
  // the part of the note it is on, when superdough doesn't name it. `as` is then the name it gets.
  part?: (handle: Strudel.SoundHandle, v: Controls, links: Links) => AudioNode | undefined
  add?: (now: number, before: number, v: Controls) => number // what turns one into the other, if not the difference
}

const same: Scale = (v) => v
const curved: Scale = (v) => globalThis.applyGainCurve?.(v) ?? v
const between =
  (min: number, max: number): Scale =>
  (v) =>
    Math.min(max, Math.max(min, v))
const num = (v: unknown, otherwise: number) => (v === undefined ? otherwise : Number(v))
const stages = (p: string) => ['attack', 'decay', 'sustain', 'release'].map((stage) => p + stage)
const has =
  (...controls: string[]) =>
  (v: Controls) =>
    controls.every((c) => v[c] !== undefined)

// --- what a note is played with, since each kind of sound has other parameters

const OSCILLATORS = ['triangle', 'square', 'sawtooth', 'sine', 'user', 'tri', 'sqr', 'saw', 'sin']
const PULSES = ['pulse', 'dco'] // with a pulse width. The dco is ours, see src/synths.
const FM_SYNTHS = [...OSCILLATORS, 'supersaw', ...PULSES, 'complex'] // this one too
const RESONATORS = ['modal', 'string', 'sympathetic'] // and these
const PITCHED_SYNTHS = [...FM_SYNTHS, 'sbd', 'goabd', ...RESONATORS]

const soundOf = (v: Controls) => {
  const name = String(v.s ?? 'triangle').toLowerCase()
  const full = v.bank ? String(v.bank).toLowerCase() + '_' + name : name
  return { name: full, ...strudel.soundData(full) }
}
const isSynth = (v: Controls, names: string[]) => {
  const { name, type } = soundOf(v)
  return type === 'synth' && names.includes(name)
}
const isWavetable = (v: Controls) => soundOf(v).type === 'wavetable'
const hasWarp = (v: Controls) => isWavetable(v) || isSynth(v, ['dco', 'complex'])
const isSample = (v: Controls) => soundOf(v).type === 'sample'
const isSoundfont = (v: Controls) => soundOf(v).type === 'soundfont' && !!soundOf(v).fonts

// --- pitch: synths have a frequency in Hz, samples are detuned in cents

const toHz: Scale = (note) => 440 * 2 ** ((note - 69) / 12)
const octaves = (v: Controls) => 2 ** num(v.octave, 0)
const baseHz = (v: Controls) => {
  if (typeof v.freq === 'number') return v.freq
  const note = typeof v.note === 'string' ? globalThis.noteToMidi?.(v.note) : v.note
  return typeof note === 'number' ? toHz(note) : NaN
}
const cents: Scale = (ratio) => 1200 * Math.log2(Math.max(0.001, Math.abs(ratio)))
const hasHz = (v: Controls) => isSynth(v, PITCHED_SYNTHS) || isWavetable(v)
const hasCents = (v: Controls) => isSample(v) || isSoundfont(v)

// --- filters

const filter = (cutoff: string, q: string, p: string): Record<string, NoteTarget> => {
  const hasLfo = (v: Controls) =>
    has(cutoff)(v) &&
    ['rate', 'sync', 'depth', 'depthfrequency', 'shape', 'skew'].some((c) => v[p + c] !== undefined) &&
    num(v[p + 'depthfrequency'] ?? v[p + 'depth'], 1) !== 0
  return {
    [cutoff]: { scale: same },
    [q]: { scale: same, ready: has(cutoff) },
    [p + 'rate']: { scale: same, ready: (v) => hasLfo(v) && v[p + 'sync'] == null },
    [p + 'sync']: { scale: same, times: strudel.cps, ready: hasLfo },
    [p + 'depth']: {
      scale: same,
      times: (v) => Number(v[cutoff]),
      ready: (v) => hasLfo(v) && v[p + 'depthfrequency'] === undefined,
    },
    [p + 'depthfrequency']: { scale: same, ready: hasLfo },
    [p + 'skew']: { scale: same, ready: hasLfo },
    [p + 'dc']: { scale: same, ready: hasLfo },
  }
}

// --- the wavetable's position and warp, and their LFOs

const tableTargets = (p: string, has: (v: Controls) => boolean): Record<string, NoteTarget> => {
  const hasLfo = (v: Controls) => has(v) && num(v[p + 'depth'], 1) !== 0
  return {
    [p]: { scale: same, ready: has },
    [p + 'rate']: { scale: same, ready: (v) => hasLfo(v) && v[p + 'sync'] == null },
    [p + 'sync']: { scale: same, times: strudel.cps, ready: hasLfo },
    [p + 'skew']: { scale: same, ready: hasLfo },
    [p + 'depth']: { scale: same, ready: hasLfo },
    [p + 'dc']: { scale: same, ready: hasLfo },
  }
}

// --- FM: up to 8 modulators, of the note (0) or of each other. See applyFM in superdough's helpers.mjs.

const MODULATORS = [1, 2, 3, 4, 5, 6, 7, 8]
interface Edge {
  control: string
  from: number
  to: number
}
const fmSuffix = (i: number) => (i === 1 ? '' : String(i))
// the control of an amount: fmi3 is short for fmi32, and counts first
const fmControl = (v: Controls, from: number, to: number) => {
  const short = 'fmi' + fmSuffix(from)
  return from === to + 1 && v[short] != null ? short : `fmi${from}${to}`
}
// in the order in which superdough connects them
const fmEdges = (v: Controls): Edge[] =>
  hasFm(v)
    ? MODULATORS.flatMap((from) =>
        [0, ...MODULATORS]
          .map((to) => ({ control: fmControl(v, from, to), from, to }))
          .filter(({ control }) => v[control]),
      )
    : []
const hasFm = (v: Controls) => isSynth(v, FM_SYNTHS) || isWavetable(v)

const first = (nodes?: AudioNode | (AudioNode | undefined)[]) => [nodes].flat()[0]
const oscillator = ({ nodes }: Strudel.SoundHandle, i: number) => {
  const node = first(nodes?.['fm_' + i])
  return node instanceof OscillatorNode ? node : undefined // noise has no pitch
}
const pitchOf = (handle: Strudel.SoundHandle, i: number) => {
  if (i) return oscillator(handle, i)?.frequency
  const source = first(handle.nodes?.source)
  if (source instanceof AudioWorkletNode) return source.parameters.get('frequency')
  return source instanceof OscillatorNode ? source.frequency : undefined
}
// a modulator goes through its amount, and then through its own frequency
const fmNodes = (handle: Strudel.SoundHandle, v: Controls, { from, to }: Edge, { inputOf, inputsOf }: Links) => {
  const param = pitchOf(handle, to)
  const others = fmEdges(v).filter((e) => e.to === to)
  const frequency = param && inputsOf(param, others.length)[others.findIndex((e) => e.from === from)]
  return { frequency, amount: inputOf(frequency) }
}

// what has to change with the frequency of a modulator, by `times` as much
const modulatorPitch = (v: Controls, i: number, times: number): Part[] => {
  const edges = fmEdges(v).filter(({ from }) => from === i)
  if (!edges.length) return []
  return [
    { as: strudel.pitchPartName('fm' + i), times, find: (handle) => [oscillator(handle, i)] },
    {
      as: strudel.partName('fmfrequency' + i),
      times,
      find: (handle, links) => edges.map((edge) => fmNodes(handle, v, edge, links).frequency),
    },
  ]
}
const ratio = (v: Controls, i: number) => num(v['fmh' + fmSuffix(i)], 1)
// the pitch of a note, and of its modulators, which follow it
const notePitch = (v: Controls, times: number): Part[] => [
  { as: 'note', times },
  ...MODULATORS.flatMap((i) => modulatorPitch(v, i, times * ratio(v, i))),
]
const startHz = (v: Controls) => (baseHz(v) || toHz(36)) * octaves(v)

const fmTargets = (i: number): Record<string, NoteTarget> => {
  const amounts = ['fmi' + fmSuffix(i), ...[0, ...MODULATORS].map((to) => `fmi${i}${to}`)]
  const amount = (control: string): NoteTarget => ({
    scale: same,
    ready: (v) => fmEdges(v).some((e) => e.control === control),
    parts: (v) => [
      {
        as: strudel.partName(control),
        times: 1,
        find: (handle, links) =>
          fmEdges(v)
            .filter((e) => e.control === control)
            .map((edge) => fmNodes(handle, v, edge, links).amount),
      },
    ],
  })
  return {
    ...Object.fromEntries(amounts.map((control) => [control, amount(control)])),
    ['fmh' + fmSuffix(i)]: {
      scale: same,
      ready: (v) => fmEdges(v).some(({ from }) => from === i),
      parts: (v) => modulatorPitch(v, i, startHz(v)),
    },
  }
}

const hasTremolo = (v: Controls) => v.tremolo !== undefined || v.tremolosync != null
const hasPhaser = (v: Controls) => has('phaserrate')(v) && num(v.phaserdepth, 0.75) > 0
const canVibrate = (v: Controls) => hasFm(v) || isSynth(v, RESONATORS) || isSample(v) || isSoundfont(v)
const hasVibrato = (v: Controls) => Number(v.vib) > 0 && canVibrate(v)
const hasDelay = (v: Controls) => Number(v.delay) > 0 && v.delaytime !== 0 && v.delayfeedback !== 0

// a list where it depends on the sound: the first that is ready counts
export const NOTE_TARGETS: Record<string, NoteTarget | NoteTarget[]> = {
  // level
  gain: { scale: curved, times: (v) => curved(num(v.velocity, 1)) },
  velocity: { scale: curved, as: 'gain', times: (v) => curved(num(v.gain, 0.8)) },
  postgain: { scale: curved },
  pan: { scale: (v) => between(-1, 1)(2 * v - 1) },
  room: { scale: same, ready: (v) => Number(v.room) > 0 }, // without any, the note has no send to change
  delay: { scale: curved, ready: hasDelay },

  // filters
  ...filter('cutoff', 'resonance', 'lp'),
  ...filter('hcutoff', 'hresonance', 'hp'),
  ...filter('bandf', 'bandq', 'bp'),

  // effects
  stretch: { scale: same },
  coarse: { scale: same },
  crush: { scale: same },
  shape: { scale: same },
  distort: { scale: same },
  distortvol: { scale: curved, ready: has('distort') },
  compressor: { scale: between(-100, 0) },
  compressorRatio: { scale: between(1, 20), ready: has('compressor') },
  compressorKnee: { scale: between(0, 40), ready: has('compressor') },
  compressorAttack: { scale: between(0, 1), ready: has('compressor') },
  compressorRelease: { scale: between(0, 1), ready: has('compressor') },
  tremolo: { scale: same, ready: (v) => v.tremolosync == null },
  tremolosync: { scale: same, times: strudel.cps },
  tremoloskew: { scale: same, ready: hasTremolo },
  phaserrate: { scale: same, ready: hasPhaser },
  phasersweep: { scale: same, times: () => 2, ready: hasPhaser },
  phasercenter: { scale: same, ready: hasPhaser },
  phaserdepth: { scale: (v) => 2 - between(0, 1.9)(v * 2), ready: hasPhaser },

  // pitch
  note: [
    { scale: toHz, parts: (v) => notePitch(v, octaves(v)), ready: (v) => hasHz(v) && !v.freq },
    { scale: (v) => 100 * v, ready: (v) => hasCents(v) && v.freq === undefined },
  ],
  freq: [
    { scale: same, parts: (v) => notePitch(v, octaves(v)), ready: hasHz },
    { scale: cents, as: 'note', ready: hasCents },
  ],
  octave: {
    scale: (v) => 2 ** v,
    parts: (v) => notePitch(v, baseHz(v)),
    ready: (v) => hasHz(v) && baseHz(v) > 0,
  },
  speed: { scale: cents, as: 'note', ready: (v) => isSample(v) && v.speed !== 0 },
  vib: { scale: same, ready: hasVibrato },
  vibmod: { scale: (v) => 100 * v, ready: hasVibrato },

  // synths
  detune: { scale: same, ready: (v) => isSynth(v, ['supersaw']) || isWavetable(v) },
  spread: { scale: between(0, 1), ready: (v) => (isSynth(v, ['supersaw']) || isWavetable(v)) && num(v.unison, 5) > 1 },
  ...Object.fromEntries(
    Object.entries({
      dco: ['dcoramp', 'dcopulse', 'dcosub'],
      complex: ['foldbias', 'foldwidth', 'cross', 'crossratio', 'crossback', 'crossfold', 'selfmod', 'complexsub'],
    }).flatMap(([sound, controls]) =>
      controls.map((control) => [
        control,
        { scale: same, as: strudel.partName(control), ready: (v: Controls) => isSynth(v, [sound]) },
      ]),
    ),
  ),
  ...Object.fromEntries(
    ['structure', 'brightness', 'damping', 'position'].map((control) => [
      control,
      { scale: between(0, 1), as: strudel.partName(control), ready: (v: Controls) => isSynth(v, RESONATORS) },
    ]),
  ),
  pw: { scale: same, ready: (v) => isSynth(v, PULSES) },
  pwrate: { scale: same, ready: (v) => isSynth(v, PULSES) && v.pwsweep !== 0 },
  pwsweep: { scale: same, ready: (v) => isSynth(v, PULSES) && v.pwsweep !== 0 },
  ...tableTargets('wt', isWavetable),
  ...tableTargets('warp', hasWarp),
  ...(Object.assign({}, ...MODULATORS.map(fmTargets)) as Record<string, NoteTarget>),
}

// --- the settings of lfo({...}), which a note can have several of

type Lfo = Record<string, unknown> & { control?: string; subControl?: string }
const lfosOf = (v: Controls) => {
  const lfos = v.lfo as (Record<string, Lfo> & { __ids?: Set<string | number> }) | undefined
  return [...(lfos?.__ids ?? [])].map((id) => ({ id: String(id), lfo: lfos![id] }))
}
// The value of a control of a note, or of a setting of one of its LFOs, which go by a name such as lfo/0/rate
export const settingOf = (v: Controls, name: string) => {
  const [lfo, id, setting] = name.split('/')
  return setting ? (v[lfo] as Record<string, Lfo> | undefined)?.[id]?.[setting] : v[name]
}
// what a relative depth is relative to: the value that the parameter starts with. Undefined when that isn't known.
const startOf = (v: Controls, { control = '', subControl }: Lfo) => {
  if (subControl) return
  if (['s', 'note', 'freq'].includes(control)) return hasFm(v) ? startHz(v) : undefined
  const target = [NOTE_TARGETS[control] ?? []].flat().find(({ ready }) => ready?.(v) ?? true)
  if (typeof v[control] !== 'number') return
  if (!target) return orbitTargets()[control] && (orbitTargets()[control].scale(v[control]) || 1)
  if (target.as || target.parts) return
  return target.scale(v[control]) * (target.times?.(v) ?? 1) || 1
}
export interface LfoTarget {
  name: string // for settingOf
  as: string
  setting: string
  times: number
}
export const lfoTargets = (v: Controls): LfoTarget[] =>
  lfosOf(v).flatMap(({ id, lfo }) => {
    const synced = lfo.sync !== undefined
    const times: Record<string, number | undefined> = {
      rate: synced ? undefined : 1,
      sync: strudel.cps(),
      depth: lfo.depthabs == null ? startOf(v, lfo) : undefined,
      depthabs: 1,
      skew: 1,
      dcoffset: 1,
    }
    return Object.entries(times).flatMap(([setting, times]) =>
      times === undefined ? [] : [{ name: `lfo/${id}/${setting}`, as: 'lfo_' + id, setting, times }],
    )
  })

// --- effects that a note doesn't have at 0, so that there would be nothing to turn up

const lfoStarts = (cutoff: string, p: string) => ({
  [p + 'depth']: { ready: (v: Controls) => has(cutoff)(v) && v[p + 'depthfrequency'] === undefined },
  [p + 'depthfrequency']: { ready: has(cutoff) },
})
// Behind a knob, these start with too little to hear instead. Not phaserdepth: there, the smallest depth
// already takes a notch out of the sound.
export const TOO_LITTLE_TO_HEAR = 1e-5
export const STARTS: Record<string, { ready: (v: Controls) => boolean; unless?: string[] }> = {
  // with FM, the pitch envelope can't follow a knob anymore
  ...Object.fromEntries(
    Object.keys(Object.assign({}, ...MODULATORS.map(fmTargets)))
      .filter((control) => control.startsWith('fmi'))
      .map((control) => [control, { ready: hasFm, unless: ['penv', ...stages('p')] }]),
  ),
  vib: { ready: canVibrate },
  pwsweep: { ready: (v) => isSynth(v, PULSES) },
  wtdepth: { ready: isWavetable },
  warpdepth: { ready: hasWarp },
  room: { ready: () => true },
  delay: { ready: (v) => v.delaytime !== 0 && v.delayfeedback !== 0 },
  ...lfoStarts('cutoff', 'lp'),
  ...lfoStarts('hcutoff', 'hp'),
  ...lfoStarts('bandf', 'bp'),
}

// --- envelopes

const any =
  (...controls: string[]) =>
  (v: Controls) =>
    controls.some((c) => v[c] != null)

// the envelope starts from the cutoff, so that belongs to it too
const filterEnvelope = (cutoff: string, p: string): EnvelopeTarget => {
  const own = [p + 'env', ...stages(p)]
  return {
    controls: [cutoff, ...own, 'fanchor'],
    as: cutoff,
    ready: (v) => has(cutoff)(v) && any(...own)(v),
    curve: (v, seconds) => filterCurve(v, cutoff, p, seconds),
  }
}
// superdough applies clip to wavetables twice
const heldFor = (v: Controls, seconds: number) => {
  if (isSynth(v, RESONATORS) && !isHeld(v)) return Infinity // these ring until they are over, as samples do
  return isWavetable(v) ? seconds * Math.min(1, num(v.clip, 1)) : seconds
}
const tableEnvelope = (p: string, has: (v: Controls) => boolean): EnvelopeTarget => {
  const own = [p + 'env', ...stages(p)]
  return {
    controls: [p, ...own],
    as: p,
    ready: (v) => has(v) && any(...own)(v),
    curve: (v, seconds) => tableCurve(v, p, heldFor(v, seconds)),
  }
}
const pitchControls = ['penv', ...stages('p')]
// without these, a sample is held for as long as it lasts, which isn't known here
const isHeld = any('clip', 'loop', 'release')
const pitchEnvelope: Omit<EnvelopeTarget, 'ready'> = {
  controls: [...pitchControls, 'panchor'],
  as: 'note',
  curve: (v, seconds) => pitchCurve(v, isSample(v) && !isHeld(v) ? Infinity : heldFor(v, seconds)),
}

// how loud a sound is at the peak of its envelope, and the envelope it has by default
const NOISES = ['pink', 'blue', 'white', 'brown', 'crackle']
const levelOf = (v: Controls): [peak: number, defaults: typeof PLAIN_LEVEL] | undefined => {
  if (isSynth(v, ['supersaw'])) return [0.3 / Math.sqrt(between(1, 100)(num(v.unison, 5))), SYNTH_LEVEL]
  if (isSynth(v, [...OSCILLATORS, ...NOISES, ...PULSES, 'complex', 'bytebeat'])) return [1, SYNTH_LEVEL]
  if (isSynth(v, RESONATORS)) return [1, PLAIN_LEVEL]
  if (isWavetable(v) || isSoundfont(v)) return [0.3, PLAIN_LEVEL]
  return isSample(v) ? [1, PLAIN_LEVEL] : undefined
}
// how long a sample lasts that isn't held
export const sampleSeconds = (v: Controls, { nodes }: Strudel.SoundHandle) => {
  if (!isSample(v) || isHeld(v)) return
  const source = [nodes?.source].flat()[0]
  if (!(source instanceof AudioBufferSourceNode) || !source.buffer) return
  return ((num(v.end, 1) - num(v.begin, 0)) * source.buffer.duration) / source.playbackRate.value
}
const levelEnvelope: EnvelopeTarget = {
  controls: stages(''),
  as: strudel.partName('level'),
  ready: (v) => !!levelOf(v) && any(...stages(''))(v),
  curve: (v, seconds, before) => levelCurve(v, before, ...levelOf(before)!, heldFor(before, seconds)),
  part: (handle, v, { inputOf }) => (isSample(v) ? inputOf(handle.node) : handle.node), // samples add a gain for cut
}

const fmEnvelope = (i: number): EnvelopeTarget => {
  const suffix = i === 1 ? '' : String(i)
  const controls = stages('fm').map((stage) => stage + suffix)
  return {
    controls,
    as: strudel.partName('fm' + i),
    ready: (v) => hasFm(v) && any(...controls)(v),
    curve: (v, seconds) => fmCurve(v, suffix, seconds),
    part: (handle, v, links) => {
      const edge = fmEdges(v).find(({ from }) => from === i)
      return edge && links.inputOf(fmNodes(handle, v, edge, links).amount)
    },
  }
}

export const ENVELOPE_TARGETS: Record<string, EnvelopeTarget> = {
  level: levelEnvelope,
  ...Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8].map((i) => ['fm' + i, fmEnvelope(i)])),
  lpenv: filterEnvelope('cutoff', 'lp'),
  hpenv: filterEnvelope('hcutoff', 'hp'),
  bpenv: filterEnvelope('bandf', 'bp'),
  wtenv: tableEnvelope('wt', isWavetable),
  warpenv: tableEnvelope('warp', hasWarp),
  // it is in cents, but of a synth only the frequency can be reached
  penvHz: {
    ...pitchEnvelope,
    // it bends what FM makes of the note, but not the modulators, which one parameter can't do
    ready: (v) =>
      hasHz(v) && !fmEdges(v).length && !isSynth(v, ['sbd', 'goabd']) && baseHz(v) > 0 && any(...pitchControls)(v),
    add: (now, before, v) => baseHz(v) * octaves(v) * (2 ** ((now - before) / 1200) - 1),
  },
  penvCents: { ...pitchEnvelope, ready: (v) => hasCents(v) && any(...pitchControls)(v) },
}

const resets = (v: Controls) => Number(v.delay) > 0
const ORBIT_TARGETS: Record<string, LiveControl> = {
  djf: { scale: same, params: (o) => [o.djfNode?.parameters.get('value')] },
  delaytime: { scale: same, params: (o) => [o.delayNode?.delayTime], ready: hasDelay, resets },
  delaysync: {
    scale: (v) => v / strudel.cps(),
    params: (o) => [o.delayNode?.delayTime],
    ready: (v) => hasDelay(v) && v.delaytime === undefined,
    resets,
  },
  delayfeedback: { scale: between(0, 0.98), params: (o) => [o.delayNode?.feedback], ready: hasDelay, resets },
}
export const orbitTargets = (): Record<string, LiveControl> =>
  Object.assign({}, ORBIT_TARGETS, ...extensions().map((x) => x.live))
