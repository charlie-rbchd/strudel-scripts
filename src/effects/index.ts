import type { FeatureContext } from '../feature'
import { addToReference } from '../shared/reference'
import { EFFECT_DOCS } from './reference'
import { preload } from '../shared/worklet'
import { installLoops } from './loops'
import { installLowPassGate } from './low-pass-gate'
import { installPerGrain } from './per-grain'
import { registerRunning, RUNNING, RUNNING_CONTROLS } from './running'
import { installTrackEffects } from './track'
import { prepareWire } from './wire'

// Effects: more of them for any sound. master() has the same for the whole mix, but for the low-pass gate, which is on
// each note.

export function installEffects(rt: FeatureContext) {
  if (!globalThis.registerControl) return
  rt.onCleanup(registerRunning([...RUNNING_CONTROLS, 'fxbus', 'fxbusgain']))
  installPerGrain(rt)
  if (globalThis.registerChainEffect) installLowPassGate(rt)
  addToReference(rt, EFFECT_DOCS)

  const nodeOn = installTrackEffects(rt, preload(rt, 'effects', [...RUNNING, { prepare: prepareWire }]))
  installLoops(rt, (orbit) => nodeOn(orbit, 'looper'))
}
