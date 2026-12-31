import {
  type BodyParts,
  createBody,
  createFilter,
  createLeveler,
  createModes,
  createString,
  type Model,
  POSITION,
  STRUCTURE,
  tightenString,
  tuneStrings,
} from '../synths/resonator'
import { type Controls, isControls } from '../shared/controls'
import { defineWorklet } from '../shared/worklet'

// Resonators that are struck by the sound of a track, as Rings does with what goes into it. They are those of the sounds
// `modal`, `string` and `sympathetic`, but go on from hit to hit, so that hits add up in them.
//
// It runs in an audio worklet (see worklet.ts), so it can't use anything from outside the function.
export const MODELS: Model[] = ['modal', 'string', 'sympathetic']
const SETTINGS = {
  resonate: [0, 0, 1], // default, from, to
  resonatestructure: [-1, -1, 1], // below 0, it is what suits the model
  resonatebrightness: [0.5, 0, 1],
  resonatedamping: [0.5, 0, 1],
  resonateposition: [-1, -1, 1], // the same
} as const
export type ResonateControl = keyof typeof SETTINGS
export const RESONATE_CONTROLS = Object.keys(SETTINGS) as ResonateControl[]
export const resonateDefault = (control: ResonateControl) => SETTINGS[control][0]
const DEFAULT_NOTE = 48
export const NOTES = ['note0', 'note1', 'note2', 'note3'] as const // MIDI, or below 0 for none
export type ResonateParams = Record<ResonateControl | (typeof NOTES)[number], number> & {
  model: number // its place in MODELS
}

interface Parts extends BodyParts {
  createBody: typeof createBody
  createLeveler: typeof createLeveler
}
// what each model has, in the order of MODELS
export const EACH = MODELS.map((model) => ({ model, structure: STRUCTURE[model], position: POSITION[model] }))
interface Voice {
  model: number
  note: number
  isStruck: boolean // or it only rings out
  level: number // from 1 to 0 while it makes place for another
  quiet: number // samples
  body: ReturnType<typeof createBody>
}

export function createResonate(rate: number, parts: Parts, models: typeof EACH) {
  const BLOCK = 32
  const RINGING = [8, 8, 6] // at once, for each model, for the CPU
  const GAIN = [1.6, 1, 0.6] // for them to be about as loud
  const SMOOTH = 1 - Math.exp(-1 / (0.01 * rate))
  const LOWS = 1 - Math.exp((-2 * Math.PI * 10) / rate) // an offset would pile up in a string
  const SAG = Math.exp(-1 / (0.09 * rate)) // for a slack string to get to its pitch
  const FADE = BLOCK / (0.01 * rate)
  const QUIET = 1e-5

  let voices: Voice[] = []
  let last: ResonateParams | undefined
  let was = ''
  let [amount, offset, pull] = [0, 0, 0]
  const limit = parts.createLeveler()
  const [struck, input, output, sum] = Array.from({ length: 4 }, () => new Float64Array(BLOCK))

  const create = (model: number, note: number): Voice => ({
    model,
    note,
    isStruck: true,
    level: 1,
    quiet: 0,
    body: parts.createBody(rate, models[model].model, parts),
  })
  // Another note is struck in a resonator of its own, while the one before rings out. Less than a semitone away, it is the
  // same one that bends.
  const choose = (p: ResonateParams) => {
    const notes = [p.note0, p.note1, p.note2, p.note3].filter((note) => note >= 0)
    if (was === (was = [p.model, ...notes].join())) return
    const before = voices.filter((voice) => voice.level === 1 && voice.model === p.model)
    voices.forEach((voice) => (voice.isStruck = false))
    const isFree = (voice: Voice) => !voice.isStruck
    for (const note of notes) {
      const same = before.filter(isFree).find((voice) => voice.note === note)
      const near = same ?? before.filter(isFree).find((voice) => Math.abs(voice.note - note) < 1)
      const voice = near ?? create(p.model, note)
      if (!near) voices.push(voice)
      voice.note = note
      voice.isStruck = true
    }
    const others = voices.filter((voice) => !voice.isStruck && voice.level === 1)
    const most = Math.max(0, RINGING[p.model] - notes.length)
    others.slice(0, Math.max(0, others.length - most)).forEach((voice) => (voice.level -= FADE))
  }

  const ring = (voice: Voice, p: ResonateParams, length: number) => {
    const { model, note, body } = voice
    const between = (x: number) => 0.9995 * Math.min(1, Math.max(0, x))
    const settings = {
      structure: between(p.resonatestructure < 0 ? models[model].structure : p.resonatestructure),
      brightness: between(p.resonatebrightness),
      damping: between(p.resonatedamping),
      position: between(p.resonateposition < 0 ? models[model].position : p.resonateposition),
    }
    const f = Math.min(0.45, Math.max(8 / rate, (440 * 2 ** ((note - 69) / 12)) / rate))
    const force = GAIN[model] * body.soften(f, settings.brightness).force
    for (let i = 0; i < length; i++) input[i] = body.burst(voice.isStruck ? struck[i] * force : 0)
    output.fill(0)
    body.ring(input, output, length, f, settings, Math.min(1, pull), true)
    let peak = 0
    const step = voice.level < 1 ? -FADE / BLOCK : 0
    for (let j = 0; j < length; j++) {
      const x = output[j] * Math.max(0, voice.level)
      voice.level += step
      peak = Math.max(peak, Math.abs(x))
      sum[j] += x
    }
    voice.quiet = peak > QUIET ? 0 : voice.quiet + length
  }

  return function play(from: Float32Array[], to: Float32Array[], p: ResonateParams) {
    // what rings out keeps its settings, such as after a fill
    if (p.resonate > 0) {
      if (!last) amount = p.resonate
      last = { ...p }
      choose(last)
    }
    const size = to[0].length
    for (let i = 0; i < size; i += BLOCK) {
      const length = Math.min(BLOCK, size - i)
      let isHeard = false
      const before = amount
      for (let j = 0; j < length; j++) {
        amount += (p.resonate - amount) * SMOOTH
        if (p.resonate === 0 && amount < 1e-5) amount = 0 // then the sound passes as it is
        const left = from[0]?.[i + j] ?? 0
        const x = (left + ((from[1] ?? from[0])?.[i + j] ?? 0)) / 2
        offset += (x - offset) * LOWS
        // what goes in follows the amount, rather than what comes out, so that it rings out when you turn it off
        struck[j] = (x - offset) * amount * (2 - amount)
        isHeard ||= Math.abs(struck[j]) > QUIET
        pull = Math.max(Math.abs(struck[j]), pull * SAG)
      }
      sum.fill(0)
      if (last)
        for (const voice of voices)
          if ((isHeard && voice.isStruck) || voice.quiet < 0.1 * rate) ring(voice, last, length)
      voices = voices.filter((voice) => voice.level > 0 && (voice.isStruck || voice.quiet < 0.1 * rate))
      let now = before
      for (let j = 0; j < length; j++) {
        now += (p.resonate - now) * SMOOTH
        if (p.resonate === 0 && now < 1e-5) now = 0
        const wet = limit(sum[j])
        const dry = (1 - now) * (1 + now)
        const [left, right] = [from[0]?.[i + j] ?? 0, (from[1] ?? from[0])?.[i + j] ?? 0]
        to[0][i + j] = left * dry + wet
        if (to[1]) to[1][i + j] = right * dry + wet
      }
    }
  }
}

// what the code gives: a note, or a few as in "c3:eb3:g3"
export const resonatorOf = ({ resonatenote = DEFAULT_NOTE, resonatemodel }: Controls) => {
  const midi = [resonatenote].flat().map((note) => {
    const name = isControls(note) ? note.note : note // of a pattern with a scale
    const number = typeof name === 'string' && Number.isNaN(Number(name)) ? globalThis.noteToMidi?.(name) : Number(name)
    return Number.isFinite(number) ? number! : -1
  })
  return {
    model: Math.max(0, MODELS.indexOf(resonatemodel as Model)),
    ...Object.fromEntries(NOTES.map((name, i) => [name, midi[i] ?? -1])),
  }
}

const param = (name: string, [defaultValue, minValue, maxValue]: readonly number[]) => ({
  name,
  defaultValue,
  minValue,
  maxValue,
})
export const resonate = defineWorklet(
  'resonate',
  [
    ...RESONATE_CONTROLS.map((name) => param(name, SETTINGS[name])),
    ...NOTES.map((name) => param(name, [-1, -1, 150])),
    param('model', [0, 0, MODELS.length - 1]),
  ],
  { createFilter, createModes, createString, tightenString, tuneStrings, createBody, createLeveler, createResonate },
  `createResonate(sampleRate, { createFilter, createModes, createString, tightenString, tuneStrings, createBody, createLeveler }, ${JSON.stringify(EACH)})`,
)
