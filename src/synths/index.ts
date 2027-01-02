import type { FeatureContext } from '../feature'
import { addToReference } from '../shared/reference'
import { SYNTH_DOCS } from './reference'
import { preload } from '../shared/worklet'
import { complex } from './complex'
import { dco } from './dco'
import { createGlide } from './glide'
import { installOscillators } from './oscillators'
import { resonator } from './resonator'
import { installResonators } from './resonators'

// Sounds of our own: two oscillators, and the plucked and struck ones. Their notes can slide from one to the next.
export function installSynths(rt: FeatureContext) {
  if (!globalThis.registerSound || !globalThis.registerControl) return
  const glide = createGlide()
  globalThis.registerControl('glide') // Strudel has it too, for another engine, so it stays when the synths go
  installOscillators(rt, glide)
  installResonators(rt, glide)
  addToReference(rt, SYNTH_DOCS)
  preload(rt, 'synths', [dco, complex, resonator])
}
