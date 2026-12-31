import type { FeatureContext } from '../feature'
import { preload } from '../shared/worklet'
import { installLoops } from './loops'
import { installPerGrain } from './per-grain'
import { ALIASES, RUNNING_CONTROLS, RUNNING } from './running'
import { installTrackEffects } from './track'

// Effects: more of them for any sound. master() has the same for the whole mix.

export function installEffects(rt: FeatureContext) {
  if (!globalThis.registerControl) return
  RUNNING_CONTROLS.forEach((name) => globalThis.registerControl!(name, ...(ALIASES[name] ?? [])))
  installPerGrain(rt)

  const nodeOn = installTrackEffects(rt, preload(rt, 'effects', RUNNING))
  installLoops(rt, (orbit) => nodeOn(orbit, 'looper'))
  rt.onCleanup(() => {
    RUNNING_CONTROLS.flatMap((name) => [name, ...(ALIASES[name] ?? [])]).forEach((name) => {
      Reflect.deleteProperty(Pattern.prototype, name)
    })
  })
}
