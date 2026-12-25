import type { Controls } from './controls'
import * as strudel from './strudel'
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
}
// A control with one parameter for the whole orbit, that the last note sets
export interface OrbitTarget {
  scale: Scale
  param: (orbit: Strudel.Orbit) => AudioParam | undefined
  ready?: (v: Controls) => boolean
}

// Controls that shape an envelope. They only make sense together: what changes is the envelope as a whole.
export interface EnvelopeTarget {
  controls: string[]
  as: string
  ready: (v: Controls) => boolean // whether the note has the envelope
  curve: (v: Controls, seconds: number, before: Controls) => Curve // seconds is how long the note is held
  // the part of the note it is on, when superdough doesn't name it. `as` is then the name it gets.
  part?: (handle: Strudel.SoundHandle, v: Controls, inputOf: InputOf) => AudioNode | undefined
  add?: (now: number, before: number, v: Controls) => number // what turns one into the other, if not the difference
}

type InputOf = (node?: AudioNode) => AudioNode | undefined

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
const FM_SYNTHS = [...OSCILLATORS, 'supersaw', 'pulse']
const PITCHED_SYNTHS = [...FM_SYNTHS, 'sbd', 'goabd']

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
const fmDepths = (v: Controls) => Object.keys(v).filter((c) => /^fmi\d*$/.test(c) && v[c])
// the modulators of FM take their pitch from the note when it starts, and wouldn't move along
const hasHz = (v: Controls) => (isSynth(v, PITCHED_SYNTHS) || isWavetable(v)) && !fmDepths(v).length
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

// --- LFOs of the wavetable's position and warp

const wavetableLfo = (p: string): Record<string, NoteTarget> => {
  const hasLfo = (v: Controls) => isWavetable(v) && num(v[p + 'depth'], 1) !== 0
  return {
    [p]: { scale: same, ready: isWavetable },
    [p + 'rate']: { scale: same, ready: (v) => hasLfo(v) && v[p + 'sync'] == null },
    [p + 'sync']: { scale: same, times: strudel.cps, ready: hasLfo },
    [p + 'skew']: { scale: same, ready: hasLfo },
  }
}

// --- FM

const fmDepth = (i: number): Record<string, NoteTarget> => {
  const control = 'fmi' + (i === 1 ? '' : i)
  return {
    [control]: {
      scale: same,
      // superdough keeps track of the last modulator only, and those of a matrix (fmi21) are lost too
      ready: (v) =>
        (isSynth(v, FM_SYNTHS) || isWavetable(v)) &&
        !!v[control] &&
        fmDepths(v).every((c) => Number(c.slice(3) || 1) <= i),
    },
  }
}

const hasTremolo = (v: Controls) => v.tremolo !== undefined || v.tremolosync != null
const hasPhaser = (v: Controls) => has('phaserrate')(v) && num(v.phaserdepth, 0.75) > 0
const hasVibrato = (v: Controls) =>
  Number(v.vib) > 0 && (isSynth(v, FM_SYNTHS) || isWavetable(v) || isSample(v) || isSoundfont(v))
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
  phasercenter: { scale: same, ready: hasPhaser },
  phaserdepth: { scale: (v) => 2 - between(0, 1.9)(v * 2), ready: hasPhaser },

  // pitch
  note: [
    { scale: toHz, times: octaves, ready: (v) => hasHz(v) && !v.freq },
    { scale: (v) => 100 * v, ready: (v) => hasCents(v) && v.freq === undefined },
  ],
  freq: [
    { scale: same, times: octaves, ready: hasHz },
    { scale: cents, as: 'note', ready: hasCents },
  ],
  octave: { scale: (v) => 2 ** v, as: 'note', times: baseHz, ready: (v) => hasHz(v) && baseHz(v) > 0 },
  speed: { scale: cents, as: 'note', ready: (v) => isSample(v) && v.speed !== 0 },
  vib: { scale: same, ready: hasVibrato },
  vibmod: { scale: (v) => 100 * v, ready: hasVibrato },

  // synths
  detune: { scale: same, ready: (v) => isSynth(v, ['supersaw']) || isWavetable(v) },
  spread: { scale: between(0, 1), ready: (v) => (isSynth(v, ['supersaw']) || isWavetable(v)) && num(v.unison, 5) > 1 },
  pw: { scale: same, ready: (v) => isSynth(v, ['pulse']) },
  pwrate: { scale: same, ready: (v) => isSynth(v, ['pulse']) && v.pwsweep !== 0 },
  ...wavetableLfo('wt'),
  ...wavetableLfo('warp'),
  ...Object.assign({}, ...[1, 2, 3, 4, 5, 6, 7, 8].map(fmDepth)),
}

// --- effects that a note doesn't have at 0, so that there would be nothing to turn up

const pitched = (v: Controls) => isSynth(v, FM_SYNTHS) || isWavetable(v)
const lfoStarts = (cutoff: string, p: string) => ({
  [p + 'depth']: { ready: (v: Controls) => has(cutoff)(v) && v[p + 'depthfrequency'] === undefined },
  [p + 'depthfrequency']: { ready: has(cutoff) },
})
// Behind a knob, these start with too little to hear instead. Not phaserdepth: there, the smallest depth
// already takes a notch out of the sound.
export const TOO_LITTLE_TO_HEAR = 1e-5
export const STARTS: Record<string, { ready: (v: Controls) => boolean; unless?: string[] }> = {
  // with FM, the pitch can't follow a knob anymore
  fmi: { ready: (v) => pitched(v) && !fmDepths(v).length, unless: ['note', 'freq', 'octave', 'penv', ...stages('p')] },
  vib: { ready: (v) => pitched(v) || isSample(v) || isSoundfont(v) },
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
const heldTable = (v: Controls, seconds: number) => seconds * Math.min(1, num(v.clip, 1))
const tableEnvelope = (p: string): EnvelopeTarget => {
  const own = [p + 'env', ...stages(p)]
  return {
    controls: [p, ...own],
    as: p,
    ready: (v) => isWavetable(v) && any(...own)(v),
    curve: (v, seconds) => tableCurve(v, p, heldTable(v, seconds)),
  }
}
const pitchControls = ['penv', ...stages('p')]
// without these, a sample is held for as long as it lasts, which isn't known here
const isHeld = any('clip', 'loop', 'release')
const pitchEnvelope: Omit<EnvelopeTarget, 'ready'> = {
  controls: [...pitchControls, 'panchor'],
  as: 'note',
  curve: (v, seconds) =>
    pitchCurve(v, isSample(v) && !isHeld(v) ? Infinity : isWavetable(v) ? heldTable(v, seconds) : seconds),
}

// how loud a sound is at the peak of its envelope, and the envelope it has by default
const NOISES = ['pink', 'blue', 'white', 'brown', 'crackle']
const levelOf = (v: Controls): [peak: number, defaults: typeof PLAIN_LEVEL] | undefined => {
  if (isSynth(v, ['supersaw'])) return [0.3 / Math.sqrt(between(1, 100)(num(v.unison, 5))), SYNTH_LEVEL]
  if (isSynth(v, [...OSCILLATORS, ...NOISES, 'pulse', 'bytebeat'])) return [1, SYNTH_LEVEL]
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
  curve: (v, seconds, before) => levelCurve(v, before, ...levelOf(before)!, heldLevel(before, seconds)),
  part: (handle, v, inputOf) => (isSample(v) ? inputOf(handle.node) : handle.node), // samples add a gain for cut
}
const heldLevel = (v: Controls, seconds: number) => (isWavetable(v) ? heldTable(v, seconds) : seconds)

const fmEnvelope = (i: number): EnvelopeTarget => {
  const suffix = i === 1 ? '' : String(i)
  const controls = stages('fm').map((stage) => stage + suffix)
  return {
    controls,
    as: strudel.partName('fm' + i),
    ready: (v) => (isSynth(v, FM_SYNTHS) || isWavetable(v)) && any(...controls)(v),
    curve: (v, seconds) => fmCurve(v, suffix, seconds),
    part: ({ nodes }, _, inputOf) => inputOf([nodes?.[`fm_${i}_gain`]].flat()[0]),
  }
}

export const ENVELOPE_TARGETS: Record<string, EnvelopeTarget> = {
  level: levelEnvelope,
  ...Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8].map((i) => ['fm' + i, fmEnvelope(i)])),
  lpenv: filterEnvelope('cutoff', 'lp'),
  hpenv: filterEnvelope('hcutoff', 'hp'),
  bpenv: filterEnvelope('bandf', 'bp'),
  wtenv: tableEnvelope('wt'),
  warpenv: tableEnvelope('warp'),
  // it is in cents, but of a synth only the frequency can be reached
  penvHz: {
    ...pitchEnvelope,
    ready: (v) => hasHz(v) && !isSynth(v, ['sbd', 'goabd']) && baseHz(v) > 0 && any(...pitchControls)(v),
    add: (now, before, v) => baseHz(v) * octaves(v) * (2 ** ((now - before) / 1200) - 1),
  },
  penvCents: { ...pitchEnvelope, ready: (v) => hasCents(v) && any(...pitchControls)(v) },
}

export const ORBIT_TARGETS: Record<string, OrbitTarget> = {
  djf: { scale: same, param: (o) => o.djfNode?.parameters.get('value') },
  delaytime: { scale: same, param: (o) => o.delayNode?.delayTime, ready: hasDelay },
  delaysync: {
    scale: (v) => v / strudel.cps(),
    param: (o) => o.delayNode?.delayTime,
    ready: (v) => hasDelay(v) && v.delaytime === undefined,
  },
  delayfeedback: { scale: between(0, 0.98), param: (o) => o.delayNode?.feedback, ready: hasDelay },
}
