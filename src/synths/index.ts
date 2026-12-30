import type { FeatureContext } from '../feature'
import { preload } from '../shared/worklet'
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
  if (globalThis.registerChainEffect) installLowPassGate(rt)
  preload(rt, 'synths', [dco, complex, resonator])
  rt.onCleanup(() => Reflect.deleteProperty(Pattern.prototype, 'glide'))
}
