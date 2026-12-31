import type { FeatureContext } from '../feature'
import { audioController } from '../shared/strudel'
import type { Evaluation } from './evaluation'
import type { Quantize } from './quantize'
import type { State } from './state'
import type { KnobSpec, Mixer } from './types'
import { snapTo } from './knobs'

const SPRING = 100 // ms after which some go back by themselves

export const isButton = ({ min, max, step }: KnobSpec) => !!step && Math.round((max - min) / step) <= 1

// Buttons: knobs that only have two values. They are pressed instead of turned, and wait for launch quantization as mutes
// do.
export function createButtons({
  rt,
  M,
  mixer,
  evaluation,
  quantize,
}: {
  rt: FeatureContext
  M: State
  mixer: Mixer
  evaluation: Evaluation
  quantize: Quantize
}) {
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

  const sendBack = (name: string) => {
    if (!is(name)) return
    delete M.pressed[name] // also while it is held
    if (isOn(name, M.live.params[name] ?? M.knobs[name].def)) mixer.set(name, M.knobs[name].min)
  }

  // Those on a control that only does something when it gets to 1, such as loopclear. They go back once that is heard.
  const springs = new Set<string>()
  const since = new Map<string, number>() // when each one got there, by performance.now()
  let landed = 0
  evaluation.onStart(() => springs.clear())
  quantize.onLand((time) => {
    const now = audioController()?.audioContext.currentTime ?? 0
    landed = performance.now() + Math.max(0, time - now) * 1000
  })
  const timer = setInterval(() => {
    for (const name of springs) {
      if (!is(name) || !isOn(name, M.live.params[name] ?? M.knobs[name].def)) since.delete(name)
      else if (!since.has(name)) since.set(name, Math.max(performance.now(), landed))
      else if (performance.now() > since.get(name)! + SPRING) sendBack(name)
    }
  }, 15)
  rt.onCleanup(() => clearInterval(timer))

  return {
    is,
    isOn,
    other,
    hold,
    release,
    releaseAll,
    sendBack,
    spring: (name: string) => void springs.add(name),
    springs: (name: string) => springs.has(name),
  }
}

export type Buttons = ReturnType<typeof createButtons>
