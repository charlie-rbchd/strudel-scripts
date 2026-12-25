import type { FeatureContext } from '../feature'
import { createCorrector } from '../pitch/corrector'
import type { Controls } from './controls'
import type { LiveInput } from './live-input'
import type { Gating } from './audio'

// Pitch and formants of the live input: s("liveinput").autotune(1).tunescale("C:minor").formant(-3)
//
// There is one corrector for the whole input, which keeps listening between notes. A note only sets how it
// corrects, at the time it starts. The input plays one note at a time, so they don't get in each other's way.

const CONTROLS = [
  'autotune',
  'tunescale',
  'tunespeed',
  'tunehumanize',
  'tuneflex',
  'tunevibrato',
  'tunetranspose',
  'formant',
] // `transpose` is Strudel's own
const ANY_NOTE = 0b111111111111
const NAMES = {
  amount: 0,
  speed: 0,
  humanize: 0,
  flex: 0,
  vibrato: -1,
  scale: ANY_NOTE,
  target: -1,
  transpose: 0,
  formant: 0,
} // the parameters, with their defaults

const CODE = `
const createCorrector = ${createCorrector.toString()}
registerProcessor(NAME, class extends AudioWorkletProcessor {
  static parameterDescriptors = ${JSON.stringify(
    Object.entries(NAMES).map(([name, defaultValue]) => ({ name, defaultValue, automationRate: 'k-rate' })),
  )}
  constructor() {
    super()
    this.corrector = createCorrector(sampleRate)
    this.settings = {}
    this.port.onmessage = () => (this.stopped = true)
  }
  process([input], [output], parameters) {
    for (const name in parameters) this.settings[name] = parameters[name][0]
    this.corrector.process(input[0], output[0], this.settings)
    return !this.stopped
  }
})`
// another name for other code, since a processor can't be replaced
const NAME = 'live-tuner-' + [...CODE].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7).toString(36)

export function createLiveTuner({ rt, L, audio }: { rt: FeatureContext; L: LiveInput; audio: Gating }) {
  if (globalThis.registerControl) CONTROLS.forEach((name) => globalThis.registerControl!(name))
  rt.onCleanup(() => CONTROLS.forEach((name) => Reflect.deleteProperty(Pattern.prototype, name)))

  const release = () => {
    try {
      if (L.tuner) L.gain?.disconnect(L.tuner)
    } catch (_) {}
    L.tuner?.port.postMessage('stop')
    L.tuner?.disconnect()
    L.tuner = null
  }

  // put a corrector behind the input
  const attach = async () => {
    const { gain } = L
    if (!gain?.context.audioWorklet) return
    const create = () =>
      new AudioWorkletNode(gain.context, NAME, {
        outputChannelCount: [1],
        channelCount: 1,
        channelCountMode: 'explicit',
      })
    let node: AudioWorkletNode
    try {
      node = create()
    } catch (_) {
      const code = `const NAME = '${NAME}'` + CODE
      const url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }))
      await gain.context.audioWorklet.addModule(url).finally(() => URL.revokeObjectURL(url))
      if (L.gain !== gain) return // stopped or started again in the meantime
      node = create()
    }
    release()
    audio.nativeConnect.call(gain, node)
    L.tuner = node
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

  return {
    attach,
    release,
    // where a note takes the input from, set to what the note asks for
    inputFor(v: Controls, time: number): AudioNode | null {
      const { tuner } = L
      if (!tuner || [v.autotune, v.tunevibrato, v.tunetranspose, v.formant].every((c) => c === undefined)) return L.gain
      const settings = {
        amount: share(v.autotune),
        speed: Math.max(0, Number(v.tunespeed ?? NAMES.speed)),
        humanize: share(v.tunehumanize),
        flex: share(v.tuneflex),
        vibrato: v.tunevibrato === undefined ? NAMES.vibrato : Math.min(3, Math.max(0, Number(v.tunevibrato))),
        scale: notesOf(v.tunescale),
        target: targetOf(v),
        transpose: octave(v.tunetranspose),
        formant: octave(v.formant),
      }
      Object.entries(settings).forEach(([name, value]) => tuner.parameters.get(name)!.setValueAtTime(value, time))
      return tuner
    },
  }
}
