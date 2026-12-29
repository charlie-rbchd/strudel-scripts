import type { FeatureContext } from '../feature'
import type { Controls } from '../shared/controls'
import * as strudel from '../shared/strudel'
import { complex } from './complex'
import { dco } from './dco'
import type { Glide } from './glide'

// The sounds `dco` and `complex`: one oscillator for each note. They are played the way Strudel plays its own synths,
// with Strudel's helpers, so that envelopes, vibrato, FM and modulators work on them too.

interface Oscillator {
  worklet: typeof dco
  sides: number
  controls: Record<string, [param: string, otherwise: number]> // besides `warp`, which both have
  hasPulse?: boolean
}
const OSCILLATORS: Record<string, Oscillator> = {
  dco: {
    worklet: dco,
    sides: 1,
    controls: { dcoramp: ['ramp', 1], dcopulse: ['pulse', 0], dcosub: ['sub', 0] },
    hasPulse: true,
  },
  complex: {
    worklet: complex,
    sides: 2,
    controls: {
      foldbias: ['bias', 0],
      foldwidth: ['width', 0],
      cross: ['cross', 0],
      crossratio: ['ratio', 1],
      crossback: ['back', 0],
      selfmod: ['self', 0],
      crossfold: ['across', 0],
      complexsub: ['sub', 0],
    },
  },
}
const number = (v: unknown, otherwise: number) => (v === undefined ? otherwise : Number(v))

export function installOscillators(rt: FeatureContext, glide: Glide) {
  Object.entries(OSCILLATORS).forEach(([name, oscillator]) => install(rt, glide, name, oscillator))
}

function install(rt: FeatureContext, glide: Glide, name: string, { worklet, sides, controls, hasPulse }: Oscillator) {
  const { helpers } = strudel
  Object.keys(controls).forEach((control) => globalThis.registerControl!(control))

  const trigger: Strudel.SoundTrigger = async (time, value, onended) => {
    const context = strudel.audioController()?.audioContext
    if (!context) return
    await worklet.prepare(context)
    if (context.currentTime > time) return // it was still loading
    const v = value as Controls & { duration: number }
    const {
      applyFM,
      applyParameterModulators,
      getADSRValues,
      getFrequencyFromValue,
      getParamADSR,
      getPitchEnvelope,
      getVibratoOscillator,
      webAudioTimeout,
    } = helpers()
    const [attack, decay, sustain, release] = getADSRValues(
      [v.attack, v.decay, v.sustain, v.release],
      'linear',
      [0.001, 0.05, 0.6, 0.01],
    )
    const held = time + v.duration
    const end = held + release + 0.01

    const hz = getFrequencyFromValue(v)
    const source = worklet.create(context, {
      numberOfInputs: 0,
      outputChannelCount: [sides],
      processorOptions: { start: time },
      parameterData: {
        frequency: hz,
        ...(hasPulse && { pulsewidth: number(v.pw, 0.5) }),
        warp: number(v.warp, 0),
        ...Object.fromEntries(
          Object.entries(controls).map(([control, [param, otherwise]]) => [param, number(v[control], otherwise)]),
        ),
      },
    })
    const param = (name: string) => source.parameters.get(name)!
    const level = new GainNode(context, { gain: 0 })
    source.connect(level)
    getParamADSR(level.gain, attack, decay, sustain, release, 0, 1, time, held, 'linear')

    getPitchEnvelope(param('detune'), v, time, held)
    glide(param('glide'), v, hz, time, v.duration)
    const vibrato = getVibratoOscillator(param('detune'), v, time)
    const fm = applyFM(param('frequency'), v, time)
    // as Strudel does it for its pulse, and for the warp of a wavetable
    const lfos = {
      pw_lfo:
        hasPulse &&
        applyParameterModulators(
          context,
          param('pulsewidth'),
          time,
          end,
          { offset: number(v.pw, 0.5), values: [], holdEnd: held, defaultValues: [] },
          { frequency: v.pwrate, depth: v.pwsweep, defaultDepth: 0.3 },
        ),
      warp_lfo: applyParameterModulators(
        context,
        param('warp'),
        time,
        end,
        {
          offset: v.warp,
          amount: v.warpenv,
          defaultAmount: 0.5,
          shape: 'linear',
          values: [v.warpattack, v.warpdecay, v.warpsustain, v.warprelease],
          holdEnd: held,
          defaultValues: [0, 0.5, 0, 0.1],
        },
        {
          frequency: v.warpsync == null ? v.warprate : strudel.cps() * Number(v.warpsync),
          depth: v.warpdepth,
          defaultDepth: 0.5,
          shape: v.warpshape,
          skew: v.warpskew,
          dcoffset: v.warpdc ?? 0,
        },
      ),
    }
    const timer = webAudioTimeout(
      context,
      () => {
        source.port.postMessage(0) // ends it
        ;[source, level, ...Object.values(lfos)].forEach((node) => node && node.disconnect())
        vibrato?.stop()
        fm?.stop()
        onended?.()
      },
      time,
      end,
    )
    const parts = Object.entries(controls).map(([control, [name]]) => [
      strudel.partName(control),
      [strudel.partOf('gain', param(name))],
    ])
    return {
      node: level,
      nodes: {
        source: [source],
        ...Object.fromEntries(
          Object.entries(lfos)
            .filter(([, lfo]) => lfo)
            .map(([name, lfo]) => [name, [lfo]]),
        ),
        ...Object.fromEntries(parts),
        ...fm?.nodes,
        ...vibrato?.nodes,
      },
      stop: (at) => timer.stop(at),
    }
  }
  strudel.registerSound(name, trigger, { type: 'synth', prebake: true })

  rt.onCleanup(() => {
    Object.keys(controls).forEach((control) => Reflect.deleteProperty(Pattern.prototype, control))
    globalThis.soundMap?.setKey(name, undefined)
  })
}
