import type { FeatureContext } from '../feature'
import type { Controls } from '../shared/controls'
import type { LiveControl } from '../shared/extensions'
import type { Input } from '.'
import { createEar, createFilters, createVocoder } from './vocoder'
import { createListener, createSinger } from './corrector'
import { createGate } from './gate'
import { createMeter, createSteady } from './meter'

// Pitch and formants of the live input: s("liveinput").tunescale("C:minor").formant(-3)
//
// Each orbit has its own singers: one for each note of a chord. They stay between notes. A note only sets how its
// singer works, at the time it starts, so a chord can't use the same one twice. One listener serves them all.

const CONTROLS = [
  'tuneamount',
  'tunescale',
  'tunespeed',
  'tunehumanize',
  'tuneflex',
  'tunevibrato',
  'tunebreath',
  'tuneharmony',
  'tunetranspose',
  'tunedrift',
  'formant',
] // `transpose` is Strudel's own
const ANY_NOTE = 0b111111111111
const NAMES = {
  amount: 0,
  speed: 0,
  humanize: 0,
  flex: 0,
  vibrato: -1,
  breath: 1,
  harmony: 0,
  scale: ANY_NOTE,
  target: -1,
  transpose: 0,
  drift: 0,
  formant: 0,
} // the parameters, with their defaults

export const NO_GATE = -100 // dB

const CODE = `
const createListener = ${createListener.toString()}
const createSinger = ${createSinger.toString()}
const createGate = ${createGate.toString()}
const createMeter = ${createMeter.toString()}
const createSteady = ${createSteady.toString()}
const createFilters = ${createFilters.toString()}
const createEar = ${createEar.toString()}
const createVocoder = ${createVocoder.toString()}
const shared = createListener(sampleRate)
const SILENCE = new Float32Array(128)
let heard = -1
registerProcessor(NAME, class extends AudioWorkletProcessor {
  static parameterDescriptors = ${JSON.stringify(
    Object.entries(NAMES).map(([name, defaultValue]) => ({ name, defaultValue, automationRate: 'k-rate' })),
  )}
  constructor({ processorOptions }) {
    super()
    this.meter = processorOptions?.isEar && createMeter(sampleRate)
    this.steady = createSteady()
    this.blocks = 0
    this.note = 0
    this.own = processorOptions?.isOwn && createListener(sampleRate) // it hears something else than the others
    this.singer = createSinger(sampleRate, this.own || shared, processorOptions)
    this.settings = {}
    this.port.onmessage = () => (this.stopped = true)
  }
  process([input], [output], parameters) {
    if (this.own) {
      this.own.hear(input[0] ?? SILENCE)
      return this.sing(output, parameters)
    }
    // all of them get the same input, at the same time, so the first one to run listens for the others
    if (heard !== currentFrame && input[0]) {
      shared.hear(input[0])
      heard = currentFrame
    }
    if (heard !== currentFrame) return !this.stopped
    if (this.meter) {
      const level = this.meter(input[0] ?? SILENCE)
      const pitch = this.steady(shared.ago(0).pitch)
      if (this.blocks++ % 4 === 0) this.port.postMessage({ pitch, level }) // each 10 ms
      return !this.stopped
    }
    return this.sing(output, parameters)
  }
  sing(output, parameters) {
    for (const name in parameters) this.settings[name] = parameters[name][0]
    this.singer.sing(output[0], this.settings)
    this.tell(this.settings.amount > 0 ? this.singer.goal() : 0)
    return !this.stopped
  }
  // the note that it goes to, when it is another one. 0 for none.
  tell(pitch) {
    const note = Math.round(pitch)
    if (note === this.note) return
    this.note = note
    this.port.postMessage(note)
  }
})
registerProcessor(NAME + '-gate', class extends AudioWorkletProcessor {
  static parameterDescriptors = [{ name: 'level', defaultValue: ${NO_GATE}, automationRate: 'k-rate' }]
  constructor() {
    super()
    this.pass = createGate(sampleRate)
    this.port.onmessage = () => (this.stopped = true)
  }
  process([input], [output], { level }) {
    if (input[0]) this.pass(input, output, level[0])
    return !this.stopped
  }
})
// notes with the same voice and number of bands share an ear
const ears = new Map()
const earFor = (bands, from) => {
  const key = from + ':' + bands
  if (!ears.has(key)) ears.set(key, { ear: createEar(sampleRate, createFilters(sampleRate, bands)), at: -1 })
  return ears.get(key)
}
registerProcessor(NAME + '-vocoder', class extends AudioWorkletProcessor {
  // superdough sets the end of a note to 0 once it is done with it
  static parameterDescriptors = [{ name: 'end', defaultValue: 1, automationRate: 'k-rate' }]
  constructor({ processorOptions: { bands, from } }) {
    super()
    this.voice = earFor(bands, from)
    this.both = new Float32Array(128)
    this.channels = [0, 1].map(() => createVocoder(sampleRate, createFilters(sampleRate, bands), this.voice.ear))
  }
  mono([left, right]) {
    if (!right) return left ?? SILENCE
    for (let i = 0; i < left.length; i++) this.both[i] = (left[i] + right[i]) / 2
    return this.both
  }
  process([sound, voice], [output], { end }) {
    if (end[0] <= 0) {
      this.port.postMessage('done')
      return false
    }
    if (this.voice.at !== currentFrame) this.voice.ear.hear(this.mono(voice))
    this.voice.at = currentFrame
    output.forEach((channel, c) => this.channels[c](sound[c] ?? sound[0] ?? SILENCE, channel))
    return true
  }
})`
// another name for other code, since a processor can't be replaced
const NAME = 'live-tuner-' + [...CODE].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7).toString(36)
export const LEAD = 0.03 // seconds by which a take plays early, to know its pitch in time
const IDLE = 10 // seconds without a note after which a singer is removed

const LASTS = 80 // ms for which a note has to be there before the mode line shows it, since noise has a pitch at times
const LINGER = 300 // ms after which one is no longer sung, so that it doesn't blink between words
const NOTES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
const nameOf = (note: number) => NOTES[note % 12] + (Math.floor(note / 12) - 1)

export interface Tuner {
  node: AudioWorkletNode
  until: number // when its last note ends, in audio time
  goal: number // the note that the voice goes to now, or 0
}

interface Heard {
  pitch: number // as a MIDI note, or 0
  level: number // from 0 to 1
}

// without any of these, a note plays the input as it is
const TUNING = CONTROLS.filter((control) => !['tunespeed', 'tunehumanize', 'tuneflex'].includes(control))
const uses = (controls: string[]) => (v: Controls) => controls.some((control) => v[control] !== undefined)
const hasTarget = uses(['note', 'freq'])
// all notes of Strudel can have a pitch, but only one of the live input or a take is something to go to
const isVoice = (v: Controls) => /^(liveinput|take[1-9])$/.test(String(v.s))
const isTuned = (v: Controls) => uses(TUNING)(v) || (isVoice(v) && hasTarget(v))
const isCorrected = (v: Controls) => uses(['tuneamount', 'tunescale'])(v) || hasTarget(v)
const between = (min: number, max: number) => (v: number) => Math.min(max, Math.max(min, v))

export function createTuner({ rt, L }: { rt: FeatureContext; L: Input }) {
  if (globalThis.registerControl) CONTROLS.forEach((name) => globalThis.registerControl!(name))
  rt.onCleanup(() => CONTROLS.forEach((name) => Reflect.deleteProperty(Pattern.prototype, name)))

  const heard: Heard = { pitch: 0, level: 0 } // what is sung now
  const ofTakes = new Map<string, Tuner>() // one for each note that plays a take
  let takes = 0
  const ready = new WeakMap<BaseAudioContext, Promise<void>>()

  const createNode = <T = number>(context: BaseAudioContext, processorOptions: object, on: (data: T) => void) => {
    const node = new AudioWorkletNode(context, NAME, {
      outputChannelCount: [1],
      channelCount: 1,
      channelCountMode: 'explicit',
      processorOptions,
    })
    node.port.onmessage = ({ data }: MessageEvent<T>) => on(data)
    return node
  }
  const discard = (node: AudioWorkletNode) => {
    try {
      L.gain?.disconnect(node)
    } catch (_) {}
    node.port.onmessage = null
    node.port.postMessage('stop')
    node.disconnect()
  }
  const remove = (key: string) => {
    const tuner = L.tuners?.get(key)
    if (tuner) discard(tuner.node)
    L.tuners?.delete(key)
  }
  const release = () => {
    L.tuners?.forEach((_, key) => remove(key))
    L.tuners = null
    if (L.ear) discard(L.ear)
    L.ear = null
    if (L.gateNode) discard(L.gateNode)
    L.gateNode = null
    heard.pitch = heard.level = 0
    forget()
  }

  const setGate = () => {
    const level = L.gateNode?.parameters.get('level')
    if (level) level.value = L.gate ?? NO_GATE
  }
  // in front of the boost, so that its level doesn't depend on that
  const addGate = (source: AudioNode, gain: GainNode) => {
    L.gateNode = new AudioWorkletNode(gain.context, NAME + '-gate')
    setGate()
    source.disconnect()
    source.connect(L.gateNode).connect(gain)
  }

  const prepare = (context: BaseAudioContext) => {
    if (!ready.has(context)) ready.set(context, addTo(context))
    return ready.get(context)!
  }
  const added = new WeakSet<BaseAudioContext>()
  const addTo = async (context: BaseAudioContext) => {
    try {
      new AudioWorkletNode(context, NAME).port.postMessage('stop')
    } catch (_) {
      const code = `const NAME = '${NAME}'` + CODE
      const url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }))
      await context.audioWorklet.addModule(url).finally(() => URL.revokeObjectURL(url))
    }
    added.add(context)
  }
  // put the gate in front of the input, and get ready to put singers behind it
  const attach = async () => {
    const { gain } = L
    if (!gain?.context.audioWorklet) return
    await prepare(gain.context)
    if (L.gain !== gain) return // stopped or started again in the meantime
    release()
    if (L.source) addGate(L.source, gain)
    L.tuners = new Map()
    // one that never sings, so that the pitch is known before the first note
    L.ear = createNode<Heard>(gain.context, { isEar: true }, (now) => Object.assign(heard, now))
    gain.connect(L.ear)
  }

  // The first note of a chord is on time, since it often is the voice itself, and the others are late by some part
  const singerOf = (orbit: unknown, n: number) => ({
    seed: Number(orbit ?? 0) + n * 0.618,
    behind: n && 0.3 + 0.7 * ((n * 0.618) % 1),
  })
  const tunerFor = (orbit: unknown, n: number, { context }: GainNode) => {
    const key = `${orbit}:${n}`
    const one = singerOf(orbit, n)
    const tuners = L.tuners!
    if (!tuners.has(key)) {
      const tuner: Tuner = { node: createNode(context, one, (note) => (tuner.goal = note)), until: 0, goal: 0 }
      L.gain!.connect(tuner.node)
      tuners.set(key, tuner)
    }
    return tuners.get(key)!
  }

  // the notes of a scale, as a bit for each. Strudel knows the scales, so ask it for the first twelve steps.
  const scales = new Map<string, number>()
  const notesOf = (scale: unknown): number => {
    if (scale === undefined) return ANY_NOTE
    const name = [scale].flat(9).join(':').replaceAll(' ', ':')
    if (!scales.has(name)) {
      const steps = Array.from({ length: 12 }, (_, i) => reify(i).scale?.(name).queryArc(0, 1)[0]?.value)
      const notes = steps.map((v) => (typeof v === 'string' ? globalThis.noteToMidi?.(v) : undefined))
      scales.set(
        name,
        notes.reduce<number>((bits, note) => (note === undefined ? bits : bits | (1 << (note % 12))), 0),
      )
    }
    return scales.get(name) || ANY_NOTE
  }
  const share = (v: unknown) => Math.min(1, Math.max(0, Number(v ?? 0)))
  const octave = (v: unknown) => Math.min(12, Math.max(-12, Number(v ?? 0))) // semitones, up or down
  const targetOf = ({ note, freq }: Controls): number => {
    if (typeof freq === 'number') return 69 + 12 * Math.log2(freq / 440)
    const midi = typeof note === 'string' ? globalThis.noteToMidi?.(note) : note
    return typeof midi === 'number' ? midi : NAMES.target
  }

  const settingsOf = (v: Controls) => {
    const target = targetOf(v)
    const goes = v.tunescale !== undefined || target >= 0 // somewhere, which turns the correction on
    return {
      amount: share(v.tuneamount ?? (goes ? 1 : NAMES.amount)),
      speed: Math.max(0, Number(v.tunespeed ?? NAMES.speed)),
      humanize: share(v.tunehumanize),
      flex: share(v.tuneflex),
      vibrato: v.tunevibrato === undefined ? NAMES.vibrato : Math.min(3, Math.max(0, Number(v.tunevibrato))),
      harmony: Number(v.tuneharmony ?? NAMES.harmony),
      breath: share(v.tunebreath ?? NAMES.breath),
      scale: notesOf(v.tunescale),
      target,
      transpose: octave(v.tunetranspose),
      drift: share(v.tunedrift),
      formant: octave(v.formant),
    }
  }
  const set = (node: AudioWorkletNode, v: Controls, time: number) =>
    Object.entries(settingsOf(v)).forEach(([name, value]) => node.parameters.get(name)!.setValueAtTime(value, time))

  // what a knob can move while a note rings, for all notes of a chord
  const control = (
    name: keyof typeof NAMES,
    scale: LiveControl['scale'],
    ready?: LiveControl['ready'],
  ): LiveControl => ({
    scale,
    ready,
    each: isTuned,
    params: (_, orbit) =>
      [...(L.tuners ?? []), ...ofTakes]
        .filter(([key]) => key.startsWith(orbit + ':'))
        .map(([, { node }]) => node.parameters.get(name)),
  })
  const live: Record<string, LiveControl> = {
    tuneamount: control('amount', between(0, 1)),
    tunespeed: control('speed', between(0, 10), isCorrected),
    tunehumanize: control('humanize', between(0, 1), isCorrected),
    tuneflex: control('flex', between(0, 1), isCorrected),
    tunevibrato: control('vibrato', between(0, 3)),
    tunebreath: control('breath', between(0, 1)),
    tuneharmony: control('harmony', (v) => v),
    tunetranspose: control('transpose', between(-12, 12)),
    tunedrift: control('drift', between(0, 1)),
    formant: control('formant', between(-12, 12)),
  }

  // The note that is sung, and the one it goes to, as in A4 → C5. Tracks can go to different ones, and then there is
  // no single one to show. Those that can't be heard don't count.
  // The last one stays, so that the mode line doesn't move each time you stop.
  let shown = { text: '', at: -Infinity }
  let next = { text: '', since: 0 }
  const forget = () => {
    shown = { text: '', at: -Infinity }
    next = { text: '', since: 0 }
  }
  const pitch = (isSilent: (orbit: number) => boolean) => {
    const now = performance.now()
    const sung = heard.level > 0 ? Math.round(heard.pitch) : 0 // below -50 dB, it is the room
    let text = ''
    if (sung) {
      const time = L.gain?.context.currentTime ?? 0
      const singing = [...(L.tuners ?? [])].filter(([key, { until }]) => until > time && !isSilent(parseInt(key)))
      const goals = new Set(singing.map(([, { goal }]) => goal).filter(Boolean))
      // as wide with a sharp as without
      const names = [sung, ...(goals.size === 1 ? goals : [])].map((note) => nameOf(note).padEnd(3, '\u00a0'))
      text = names.join(' → ')
    }
    if (text !== next.text) next = { text, since: now }
    if (text && (text === shown.text || now - next.since >= LASTS)) shown = { text, at: now }
    return { text: shown.text, isSung: now - shown.at < LINGER }
  }

  return {
    heard: heard as Readonly<Heard>,
    notesOf,
    // makes a sound say what a voice says. `from` tells voices apart.
    vocoder(context: BaseAudioContext, voice: AudioNode, bands: number, from: string) {
      const node = new AudioWorkletNode(context, NAME + '-vocoder', {
        numberOfInputs: 2,
        outputChannelCount: [2],
        processorOptions: { bands, from },
      })
      voice.connect(node, 0, 1)
      // more than once when the browser is busy
      node.port.onmessage = () => {
        node.port.onmessage = null
        try {
          voice.disconnect(node)
        } catch (_) {} // the voice is gone
      }
      return node
    },
    isReady: (context: BaseAudioContext) => added.has(context),
    attach,
    prepare,
    isTuned,
    // A singer for a note that plays something else than the live input. `lead` is how much earlier it plays.
    forNote(
      v: Controls,
      source: AudioNode,
      { n, lead }: { n: number; lead: number },
    ): { node: AudioNode; release(): void } {
      const key = `${v.orbit}:take${takes++}`
      const node = createNode(source.context, { ...singerOf(v.orbit, n), isOwn: true, lead }, () => {})
      set(node, v, source.context.currentTime) // at once, since it plays early
      source.connect(node)
      ofTakes.set(key, { node, until: Infinity, goal: 0 })
      return {
        node,
        release() {
          ofTakes.delete(key)
          node.port.postMessage('stop')
          node.disconnect()
        },
      }
    },
    release,
    setGate,
    live,
    pitch,
    // where a note takes the input from, set to what the note asks for. `n` counts the notes of a chord.
    inputFor(v: Controls, n: number, time: number): AudioNode | null {
      const { gain, tuners } = L
      if (!gain || !tuners || !isTuned(v)) return gain
      const { currentTime } = gain.context
      tuners.forEach(({ until }, key) => until + IDLE < currentTime && remove(key))
      const tuner = tunerFor(v.orbit, n, gain)
      tuner.until = Math.max(tuner.until, time + Number(v.duration ?? Infinity))
      set(tuner.node, v, time)
      return tuner.node
    },
  }
}
