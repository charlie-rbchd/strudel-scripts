import type { State } from './state'
import type { KnobSpec } from './types'
import { snapTo } from './knobs'

export const isButton = ({ min, max, step }: KnobSpec) => !!step && Math.round((max - min) / step) <= 1

// Buttons: knobs that only have two values. They are pressed instead of turned, and wait for launch quantization as mutes
// do.
export function createButtons({ M }: { M: State }) {
  const is = (name: string) => !!M.knobs[name] && isButton(M.knobs[name])
  const isOn = (name: string, value: number) => snapTo(M.knobs[name], value) !== M.knobs[name].min
  const other = (name: string, params: Record<string, number>) => {
    const spec = M.knobs[name]
    return isOn(name, params[name] ?? spec.def) ? spec.min : snapTo(spec, spec.max)
  }

  // for as long as a key is down
  const holds = new Map<string, string>() // key code -> the button it holds
  const hold = (source: string, name: string, value = other(name, M.live.params)) => {
    if (name in M.pressed) return // already held, by this key or another
    M.pressed[name] = value
    holds.set(source, name)
  }
  const release = (source: string) => {
    const name = holds.get(source)
    if (name !== undefined) delete M.pressed[name]
    holds.delete(source)
  }
  const releaseAll = () => [...holds.keys()].forEach(release)

  return { is, isOn, other, hold, release, releaseAll }
}

export type Buttons = ReturnType<typeof createButtons>
