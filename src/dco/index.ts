import type { FeatureContext } from '../feature'
import type { Controls } from '../shared/controls'
import * as strudel from '../shared/strudel'
import { dco } from './oscillator'

// The sound `dco`: the oscillator of a Juno, for each note. It is played the way Strudel plays its own synths, with
// Strudel's helpers, so that envelopes, vibrato, FM and modulators work on it too.

const LEVELS = { dcoramp: 'ramp', dcopulse: 'pulse', dcosub: 'sub' }
const number = (v: unknown, otherwise: number) => (v === undefined ? otherwise : Number(v))

export function installDco(rt: FeatureContext) {
  const { helpers } = strudel
  if (!globalThis.registerSound || !globalThis.registerControl) return
  Object.keys(LEVELS).forEach((name) => globalThis.registerControl!(name))

  const trigger: Strudel.SoundTrigger = async (time, value, onended) => {
    const context = strudel.audioController()?.audioContext
    if (!context) return
    await dco.prepare(context)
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

    const source = dco.create(context, {
      numberOfInputs: 0,
      outputChannelCount: [1],
      processorOptions: { start: time },
      parameterData: {
        frequency: getFrequencyFromValue(v),
        pulsewidth: number(v.pw, 0.5),
        warp: number(v.warp, 0),
        ramp: number(v.dcoramp, 1),
        pulse: number(v.dcopulse, 0),
        sub: number(v.dcosub, 0),
      },
    })
    const param = (name: string) => source.parameters.get(name)!
    const level = new GainNode(context, { gain: 0 })
    source.connect(level)
    getParamADSR(level.gain, attack, decay, sustain, release, 0, 1, time, held, 'linear')

    getPitchEnvelope(param('detune'), v, time, held)
    const vibrato = getVibratoOscillator(param('detune'), v, time)
    const fm = applyFM(param('frequency'), v, time)
    // as Strudel does it for its pulse, and for the warp of a wavetable
    const lfos = {
      pw_lfo: applyParameterModulators(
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
        ;[source, level, ...Object.values(lfos)].forEach((node) => node?.disconnect())
        vibrato?.stop()
        fm?.stop()
        onended?.()
      },
      time,
      end,
    )
    const levels = Object.entries(LEVELS).map(([control, name]) => [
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
        ...Object.fromEntries(levels),
        ...fm?.nodes,
        ...vibrato?.nodes,
      },
      stop: (at) => timer.stop(at),
    }
  }
  strudel.registerSound('dco', trigger, { type: 'synth', prebake: true })

  // ahead of the first note, once the prebake has run, since it can have settings for the audio
  const timeout = setTimeout(() => {
    const context = strudel.audioController()?.audioContext
    if (context?.audioWorklet) dco.prepare(context).catch((err) => console.warn('dco:', err))
  })
  rt.onCleanup(() => {
    clearTimeout(timeout)
    Object.keys(LEVELS).forEach((name) => Reflect.deleteProperty(Pattern.prototype, name))
    globalThis.soundMap?.setKey('dco', undefined)
  })
}
