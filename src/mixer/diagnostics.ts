import type { FeatureContext } from '../feature'
import type { State } from './state'
import type { Gating } from './audio'
import type { Mixer } from './types'

// Diagnostics: diag(), hardReset(), check()
export function createDiagnostics({
  rt,
  M,
  audio,
  mixer,
}: {
  rt: FeatureContext
  M: State
  audio: Gating
  mixer: Mixer
}) {
  mixer.diag = () => {
    const ctrl = globalThis.getSuperdoughAudioController?.()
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
      underruns: ctx?.playoutStats?.underrunEvents,
      underrunSeconds: ctx?.playoutStats?.fallbackFramesDuration,
      connectPatched: AudioNode.prototype.connect !== audio.nativeConnect,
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
      '__mixerFillKeys',
      '__mixerLive',
    ]
    shared.forEach((k) => Reflect.deleteProperty(globalThis, k))
    console.log('mixer reset: re-evaluate the pattern, then the prebake')
  }

  // the mixer leans on things Strudel doesn't promise, so say so when one is missing
  mixer.check = () => {
    const ok: Record<string, boolean> = {
      'Pattern/signal/stack':
        typeof Pattern === 'function' && typeof signal === 'function' && typeof stack === 'function',
      getSuperdoughAudioController: typeof globalThis.getSuperdoughAudioController === 'function',
      strudelMirror: !!globalThis.strudelMirror?.repl?.state && !!globalThis.strudelMirror.repl.scheduler,
      '.code-container': !!document.querySelector('.code-container'),
      activePattern: !!sessionStorage.getItem('activePattern'),
      userPatterns: !!localStorage.getItem('strudel-settingsuserPatterns'),
    }
    const missing = Object.keys(ok).filter((k) => !ok[k])
    if (missing.length) console.warn('mixer: missing Strudel dependencies:', missing.join(', '))
    return ok
  }
  const checkTimer = setTimeout(mixer.check, 500)
  rt.onCleanup(() => clearTimeout(checkTimer))
}
