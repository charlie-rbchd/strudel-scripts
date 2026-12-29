import type { FeatureContext } from '../feature'
import * as strudel from '../shared/strudel'
import { gate, installLowPassGate } from './low-pass-gate'
import { installPerGrain } from './per-grain'
import { RUNNING_CONTROLS, RUNNING } from './running'
import { installTrackEffects } from './track'

// Effects: more of them for any sound. master() has the same for the whole mix.

export function installEffects(rt: FeatureContext) {
  if (!globalThis.registerChainEffect || !globalThis.registerControl) return
  RUNNING_CONTROLS.forEach((name) => globalThis.registerControl!(name))
  installPerGrain(rt)

  const loaded = new WeakMap<BaseAudioContext, 'loading' | 'ready'>()
  const prepare = (context: BaseAudioContext) => {
    if (loaded.has(context)) return
    loaded.set(context, 'loading')
    Promise.all([...RUNNING, gate].map((effect) => effect.prepare(context))).then(
      () => loaded.set(context, 'ready'),
      (err) => console.warn('effects:', err),
    )
  }
  const isReady = (context: BaseAudioContext) => {
    prepare(context)
    return loaded.get(context) === 'ready'
  }
  installTrackEffects(rt, isReady)
  installLowPassGate(rt, isReady)
  // ahead of the first note, which may be a long one. Once the prebake has run, since it can have settings for the audio.
  const timer = setTimeout(() => {
    const context = strudel.audioController()?.audioContext
    if (context?.audioWorklet) prepare(context)
  })
  rt.onCleanup(() => {
    clearTimeout(timer)
    RUNNING_CONTROLS.forEach((name) => {
      Reflect.deleteProperty(Pattern.prototype, name)
    })
  })
}
