import type { FeatureContext } from '../feature'
import type { Controls } from '../shared/controls'
import * as strudel from '../shared/strudel'
import type { Glide } from './glide'
import { type Model, resonator } from './resonator'

// The sounds `modal`, `string` and `sympathetic`: each note is a short burst that rings in a resonator of its own. Like
// a sample, it rings until it is over, unless it has a `clip` or a `release`.

const CONTROLS = ['structure', 'brightness', 'damping', 'position']
const STRUCTURE: Record<Model, number> = { modal: 0.78, string: 0.7, sympathetic: 0.4 } // a bar, a string with some twang, and fifths
const POSITION: Record<Model, number> = { modal: 0.3, string: 0.2, sympathetic: 0.3 }
const RINGING: Record<Model, number> = { modal: 16, string: 16, sympathetic: 4 } // notes on an orbit, for the CPU
const LONGEST = 30 // seconds
const FADE = 0.01 // seconds, for a note that has to make place

export function installResonators(rt: FeatureContext, glide: Glide) {
  const ringing = new Map<string, { time: number; level: AudioParam }[]>()

  const triggerOf =
    (model: Model): Strudel.SoundTrigger =>
    async (time, value, onended) => {
      const context = strudel.audioController()?.audioContext
      if (!context) return
      await resonator.prepare(context)
      if (context.currentTime > time) return // it was still loading
      const v = value as Controls & { duration: number }
      const { getADSRValues, getFrequencyFromValue, getParamADSR, getPitchEnvelope, getVibratoOscillator } =
        strudel.helpers()
      const [attack, decay, sustain, release] = getADSRValues(
        [v.attack, v.decay, v.sustain, v.release],
        'linear',
        [0.001, 0.001, 1, 0.01],
      )
      const isHeld = v.clip !== undefined || v.release !== undefined
      const held = time + (isHeld ? v.duration : LONGEST)
      const hz = getFrequencyFromValue(v)

      const source = resonator.create(context, {
        numberOfInputs: 0,
        outputChannelCount: [1],
        processorOptions: { start: time, model },
        parameterData: {
          frequency: hz,
          ...Object.fromEntries(CONTROLS.map((name) => [name, Number(v[name] ?? 0.5)])),
          position: Number(v.position ?? POSITION[model]),
          structure: Number(v.structure ?? STRUCTURE[model]),
        },
      })
      const param = (name: string) => source.parameters.get(name)!
      const level = new GainNode(context, { gain: 0 })
      source.connect(level)
      getParamADSR(level.gain, attack, decay, sustain, release, 0, 1, time, held, 'linear')
      getPitchEnvelope(param('detune'), v, time, held)
      const vibrato = getVibratoOscillator(param('detune'), v, time)
      glide(param('glide'), v, hz, time, v.duration)

      const orbit = `${model}:${v.orbit}`
      const others = ringing.get(orbit) ?? []
      const voice = { time, level: param('level') }
      others.push(voice)
      ringing.set(orbit, others)
      if (others.length > RINGING[model]) others.shift()!.level.setTargetAtTime(0, time, FADE)

      const timer = strudel.helpers().webAudioTimeout(
        context,
        () => {
          source.port.postMessage(0) // ends it
          source.port.onmessage = null
          source.disconnect()
          level.disconnect()
          vibrato?.stop()
          if (others.includes(voice)) others.splice(others.indexOf(voice), 1)
          onended?.()
        },
        time,
        held + release + 0.01,
      )
      source.port.onmessage = () => timer.stop() // it can't be heard anymore
      return {
        node: level,
        nodes: {
          source: [source],
          ...Object.fromEntries(
            CONTROLS.map((name) => [strudel.partName(name), [strudel.partOf('gain', param(name))]]),
          ),
          ...vibrato?.nodes,
        },
        stop: (at) => timer.stop(at),
      }
    }

  const models = Object.keys(STRUCTURE) as Model[]
  CONTROLS.forEach((name) => globalThis.registerControl!(name))
  models.forEach((model) => strudel.registerSound(model, triggerOf(model), { type: 'synth', prebake: true }))
  rt.onCleanup(() => {
    CONTROLS.forEach((name) => Reflect.deleteProperty(Pattern.prototype, name))
    models.forEach((model) => globalThis.soundMap?.setKey(model, undefined))
  })
}
