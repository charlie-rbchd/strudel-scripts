import type { State } from './state'
import type { Gating } from './audio'
import type { Evaluation } from './evaluation'
import type { OutputWatch } from './output-watch'
import type { Mixer } from './types'
import { extensions } from '../shared/extensions'
import * as strudel from '../shared/strudel'

// Diagnostics: diag(), hardReset(), check()
export function createDiagnostics({
  M,
  audio,
  output,
  evaluation,
  mixer,
}: {
  M: State
  audio: Gating
  output: OutputWatch
  evaluation: Evaluation
  mixer: Mixer
}) {
  mixer.diag = () => {
    const ctrl = strudel.audioController()
    const ctx = ctrl?.audioContext
    return {
      orbits: ctrl ? Object.keys(ctrl.nodes).length : null,
      orbitOf: { ...M.orbitOf },
      freeOrbits: [...M.freeOrbits],
      gates: audio.gates.size,
      gateEntries: [...audio.gates.values()].map((e) => e.orbit + (e.dry ? ' dry' : ' send') + ' g=' + e.g),
      tracks: M.tracks.length,
      bank: M.bankId,
      scene: M.scene,
      scenes: Object.keys(M.scenes),
      sampleRate: ctx?.sampleRate,
      state: ctx?.state,
      baseLatency: ctx?.baseLatency,
      outputLatency: ctx?.outputLatency,
      speed: output.speed(), // of the audio clock, normally 1
      underruns: ctx?.playbackStats?.underrunEvents,
      underrunSeconds: ctx?.playbackStats?.underrunDuration,
      connectPatched: AudioNode.prototype.connect !== audio.nativeConnect,
      ...Object.assign({}, ...extensions().map((x) => x.diag?.())),
    }
  }

  mixer.hardReset = () => {
    globalThis.__mixerCleanup?.()
    const shared: (keyof typeof globalThis)[] = [
      '__mixerState',
      '__mixerOrbitsOf',
      '__mixerUsers',
      '__mixerGates',
      '__mixerFillSeen',
      '__mixerFillState',
      '__mixerFillCount',
      '__mixerFillKeys',
      '__mixerKnobSources',
    ]
    shared.forEach((k) => Reflect.deleteProperty(globalThis, k))
    console.log('mixer reset: re-evaluate the pattern, then the prebake')
  }

  // the mixer leans on things Strudel doesn't promise, so say so when one is missing
  mixer.check = () => {
    const ok = strudel.dependencies()
    const missing = Object.keys(ok).filter((k) => !ok[k])
    if (missing.length) console.warn('mixer: missing Strudel dependencies:', missing.join(', '))
    return ok
  }
  // once some code has run, as Strudel only stores which pattern it is from then on
  let isChecked = false
  evaluation.onSettled(() => {
    if (!isChecked) mixer.check()
    isChecked = true
  })
}
