import type { FeatureContext } from '../feature'
import { preload } from '../shared/worklet'
import { installLoops } from './loops'
import { installLowPassGate } from './low-pass-gate'
import { installPerGrain } from './per-grain'
import { ALIASES, RUNNING_CONTROLS, RUNNING } from './running'
import { installTrackEffects } from './track'
import { prepareWire } from './wire'

// Effects: more of them for any sound. master() has the same for the whole mix, but for the low-pass gate, which is on
// each note.

export function installEffects(rt: FeatureContext) {
  if (!globalThis.registerControl) return
  const CONTROLS = [...RUNNING_CONTROLS, 'fxbus', 'fxbusgain']
  CONTROLS.forEach((name) => globalThis.registerControl!(name, ...(ALIASES[name] ?? [])))
  installPerGrain(rt)
  if (globalThis.registerChainEffect) installLowPassGate(rt)

  const nodeOn = installTrackEffects(rt, preload(rt, 'effects', [...RUNNING, { prepare: prepareWire }]))
  installLoops(rt, (orbit) => nodeOn(orbit, 'looper'))
  rt.onCleanup(() => {
    CONTROLS.flatMap((name) => [name, ...(ALIASES[name] ?? [])]).forEach((name) => {
      Reflect.deleteProperty(Pattern.prototype, name)
    })
  })
}
