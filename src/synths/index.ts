import type { FeatureContext } from '../feature'
import * as strudel from '../shared/strudel'
import { complex } from './complex'
import { dco } from './dco'
import { createGlide } from './glide'
import { installLowPassGate } from './low-pass-gate'
import { installOscillators } from './oscillators'
import { resonator } from './resonator'
import { installResonators } from './resonators'

// Sounds of our own: two oscillators, and the plucked and struck ones. Their notes can slide from one to the next, and go
// through a low-pass gate, as those of any other sound can.
export function installSynths(rt: FeatureContext) {
  if (!globalThis.registerSound || !globalThis.registerControl) return
  const glide = createGlide()
  globalThis.registerControl('glide')
  installOscillators(rt, glide)
  installResonators(rt, glide)
  const prepareGate = globalThis.registerChainEffect && installLowPassGate(rt)

  // ahead of the first note, once the prebake has run, since it can have settings for the audio
  const timeout = setTimeout(() => {
    const context = strudel.audioController()?.audioContext
    if (!context?.audioWorklet) return
    prepareGate?.(context)
    ;[dco, complex, resonator].forEach((x) => x.prepare(context).catch((err) => console.warn('synths:', err)))
  })
  rt.onCleanup(() => {
    clearTimeout(timeout)
    Reflect.deleteProperty(Pattern.prototype, 'glide')
  })
}
