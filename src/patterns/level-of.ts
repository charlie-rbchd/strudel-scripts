import type { FeatureContext } from '../feature'
import { extensions } from '../shared/extensions'
import { following, type Word, wordOf } from '../shared/follow'
import { valIn } from '../shared/range'
import type { Ears } from './ears'

// levelOf('drums', min, max, curve): how loud a track is, as a control for another one
export function installLevelOf(rt: FeatureContext, ears: Ears) {
  const other = (name: string) => extensions().find((x) => x.level)?.level!(name)

  globalThis.levelOf = (track, min = 0, max = 1, shape = 'lin') => {
    const name = wordOf(track)
    if (other(name) === undefined) ears.follow(name, 'levelOf')
    let curve = wordOf(shape) === 'log' ? ('log' as const) : ('lin' as const)
    if (curve === 'log' && (min <= 0 || max <= 0)) {
      console.warn('levelOf: log curve needs min > 0 and max > 0, using linear')
      curve = 'lin'
    }
    const read = () => valIn({ min, max, curve }, other(name) ?? ears.level(name))
    return following(signal(read), ['level', name, min, max, curve].join(':'), read)
  }

  rt.onCleanup(() => {
    if (!rt.reinstalling) Reflect.deleteProperty(globalThis, 'levelOf')
  })
}

declare global {
  var levelOf: (track: Word, min?: number, max?: number, curve?: Word) => Pattern
}
