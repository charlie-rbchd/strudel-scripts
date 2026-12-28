import type { FeatureContext } from '../feature'
import type { Controls } from '../shared/controls'
import * as strudel from '../shared/strudel'
import { grains, GRAIN_CONTROLS } from './grains'
import { juno } from './juno'
import { tape } from './tape'
import { installTrackGrains } from './track-grains'

// Effects: more of them for any sound. master() has the same for the whole mix.

interface NoteEffect {
  controls: string[] // it is there when a note has one of these
  prepare(context: BaseAudioContext): Promise<void>
  make(context: BaseAudioContext, v: Controls): AudioNode | undefined
}

const EFFECTS: NoteEffect[] = [
  {
    controls: ['wow', 'flutter'],
    prepare: tape.prepare,
    make: (context, { wow = 0, flutter = 0 }) =>
      Number(wow) > 0 || Number(flutter) > 0
        ? tape.create(context, { parameterData: { wow: Number(wow), flutter: Number(flutter) } })
        : undefined,
  },
  {
    controls: ['juno'],
    prepare: juno.prepare,
    make: (context, { juno: mode }) =>
      Number(mode) > 0
        ? juno.create(context, {
            channelCount: 2,
            channelCountMode: 'explicit',
            outputChannelCount: [2],
            parameterData: { mode: Number(mode) },
          })
        : undefined,
  },
]

export function installEffects(rt: FeatureContext) {
  const register = globalThis.registerChainEffect
  if (!register || !globalThis.registerControl) return
  const names = EFFECTS.flatMap(({ controls }) => controls)
  const all = [...names, ...GRAIN_CONTROLS]
  all.forEach((name) => globalThis.registerControl!(name))

  const loaded = new WeakMap<BaseAudioContext, 'loading' | 'ready'>()
  const prepare = (context: BaseAudioContext) => {
    if (loaded.has(context)) return
    loaded.set(context, 'loading')
    Promise.all([...EFFECTS, grains].map((effect) => effect.prepare(context))).then(
      () => loaded.set(context, 'ready'),
      (err) => console.warn('effects:', err),
    )
  }
  for (const { controls, make } of EFFECTS)
    for (const name of controls)
      register(name, ({ audioContext, fx }) => {
        const v = fx as Controls
        if (controls.find((control) => v[control] !== undefined) !== name) return // another one of them makes it
        prepare(audioContext)
        // without it, a note plays as it is
        return loaded.get(audioContext) === 'ready' ? make(audioContext, v) : undefined
      })
  installTrackGrains(rt, (context) => {
    prepare(context)
    return loaded.get(context) === 'ready'
  })
  // ahead of the first note, which may be a long one. Once the prebake has run, since it can have settings for the audio.
  const timer = setTimeout(() => {
    const context = strudel.audioController()?.audioContext
    if (context?.audioWorklet) prepare(context)
  })
  rt.onCleanup(() => {
    clearTimeout(timer)
    names.forEach((name) => {
      register(name, () => undefined)
    })
    all.forEach((name) => {
      Reflect.deleteProperty(Pattern.prototype, name)
    })
  })
}
