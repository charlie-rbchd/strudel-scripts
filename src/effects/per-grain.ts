import type { FeatureContext } from '../feature'
import type { Controls } from '../shared/controls'
import * as strudel from '../shared/strudel'
import type { LoopAnswer } from './loops'
import { EACH, GRAIN_CONTROLS, grainClock, grainLimits, type EachGrain, type GrainValues } from './grains'

// perGrain(): a pattern that gives each grain its own value, rather than each note. Those of a pattern with steps are
// taken in turn, and one that moves all the time is read when the grain starts.
//
// A pattern can't be asked from the audio thread, so that gets a list of the values to come. Grains have a number, which
// is their place on the beat, and from which their value follows. So nothing skips when a list is replaced: when it runs
// out, when there are more or fewer grains in a cycle, and when a knob in the pattern moves.

const MANY = 128 // values in a list
const CHECK = 30 // milliseconds between two looks at whether a knob moved
const PROBE = 4 // values that it looks at then
const LATER = 0.0037 // cycles, enough for rand to give other numbers, and too little to matter for an LFO
const COUNTED = 64 // cycles, after which the number of steps is taken to repeat. One that drops steps at random can skip some.

// What a control gets as its value. Symbols, as every feature has a copy of this file.
const PATTERN = Symbol.for('strudel-scripts.perGrain')
const patternOf = (value: unknown) =>
  value && typeof value === 'object' ? (value as { [PATTERN]?: Pattern })[PATTERN] : undefined

export function installPerGrain(rt: FeatureContext) {
  Pattern.prototype.perGrain = function () {
    const value = Object.defineProperty({ toString: () => 'per grain' }, PATTERN, { value: this })
    return signal(() => value)
  }
  rt.onCleanup(() => Reflect.deleteProperty(Pattern.prototype, 'perGrain'))
}

const ask = (pat: Pattern, begin: number, end: number) => pat.queryArc(begin, end, { heard: true })
const stepsIn = (pat: Pattern, cycle: number) =>
  ask(pat, cycle, cycle + 1)
    .filter(({ whole, part }) => whole && whole.begin.valueOf() === part.begin.valueOf())
    .sort((a, b) => a.part.begin.valueOf() - b.part.begin.valueOf())
    .map(({ value }) => Number(value))

// the number of steps in each cycle, or null for a pattern that moves all the time
const counts = new WeakMap<Pattern, number[] | null>()
const countsOf = (pat: Pattern) => {
  if (!counts.has(pat)) {
    const moves = ask(pat, 0, 1).some(({ whole }) => !whole)
    counts.set(pat, moves ? null : Array.from({ length: COUNTED }, (_, cycle) => stepsIn(pat, cycle).length))
  }
  return counts.get(pat)!
}

// The values of some grains in a row, the first of which is number `from` since the start of cycle 0. `apart` is how
// many cycles there are between two, and `later` how much later it reads one that moves all the time.
export function valuesOf(pat: Pattern, from: number, many: number, apart: number, later = 0): number[] {
  const steps = countsOf(pat)
  if (!steps)
    return Array.from({ length: many }, (_, i) => {
      const at = (from + i) * apart + later
      return Number(ask(pat, at, at)[0]?.value)
    })
  const all = steps.reduce((sum, count) => sum + count, 0)
  if (!all) return []
  let skip = from - Math.floor(from / all) * all
  let cycle = 0
  while (skip >= steps[cycle]) skip -= steps[cycle++]
  cycle += Math.floor(from / all) * COUNTED
  const values: number[] = []
  for (const last = cycle + MANY * COUNTED; values.length < skip + many && cycle < last; cycle++)
    values.push(...stepsIn(pat, cycle))
  return values.slice(skip, skip + many)
}

// what sends the values to the node of the grains
interface Feed {
  set(v: Controls, at: number): void
  stop(): void
}
const createFeed = (node: AudioWorkletNode): Feed => {
  let patterns: Partial<Record<EachGrain, Pattern>> = {}
  let since = 0 // the audio time from which they count
  let density = 0
  let first = 0 // of the list that was sent last
  let probe = ''
  let timer: ReturnType<typeof setInterval> | undefined

  const read = (from: number, many: number) => {
    const { cycle, origin } = grainClock()
    // the grains count from another cycle, see grainClock
    const other = Math.round((((strudel.startOf(0) ?? 0) - origin) / cycle) * density)
    const values: GrainValues['values'] = {}
    EACH.forEach((name, i) => {
      const pat = patterns[name]
      if (!pat) return
      // not quite at the same time for each control, or two that use rand would get the same numbers
      const list = valuesOf(pat, from - other, many, 1 / (density || 1), i * LATER)
      if (list.length) values[name] = list.map((value) => grainLimits(name, value))
    })
    return values
  }
  const send = (from: number) => {
    first = from
    try {
      const message: GrainValues = { at: since, from, density, values: read(from, MANY) }
      node.port.postMessage(message)
      probe = JSON.stringify(read(from, PROBE))
    } catch (err) {
      console.warn('perGrain:', err) // an error in the pattern
    }
  }
  const check = () => {
    try {
      if (JSON.stringify(read(first, PROBE)) !== probe) node.port.postMessage({ again: true })
    } catch (_) {} // told about when it was sent
  }
  // the grains ask for more
  node.port.onmessage = ({ data }: MessageEvent<{ grain: number; density: number } | LoopAnswer>) => {
    if (!('grain' in data)) return
    density = data.density
    send(data.grain)
  }

  return {
    set(v, at) {
      const now = Object.fromEntries(EACH.map((name) => [name, patternOf(v[name])]))
      if (EACH.every((name) => now[name] === patterns[name])) return
      patterns = now
      since = at
      density = Math.fround(grainLimits('graindensity', Number(v.graindensity ?? NaN))) // as the grains see it
      const { cycle, origin } = grainClock()
      send(density ? Math.floor(((at - origin) / cycle) * density) - 1 : 0)
      clearInterval(timer)
      timer = EACH.some((name) => patterns[name]) ? setInterval(check, CHECK) : undefined
    },
    stop() {
      clearInterval(timer)
      node.port.onmessage = null
    },
  }
}

// On the node, since it can go on when the prebake is evaluated again
type Fed = AudioWorkletNode & { perGrain?: Feed }
let isWarned = false
export const feedGrains = (node: Fed, v: Controls, at: number) => {
  const wrong = Object.keys(GRAIN_CONTROLS).filter(
    (name) => patternOf(v[name]) && !(EACH as readonly string[]).includes(name),
  )
  if (wrong.length && !isWarned) console.warn(`perGrain: ${wrong.join(', ')} can't be different for each grain`)
  isWarned = wrong.length > 0
  if (node.perGrain || EACH.some((name) => patternOf(v[name]))) (node.perGrain ??= createFeed(node)).set(v, at)
}
export const stopFeeding = (node: Fed) => {
  node.perGrain?.stop()
  delete node.perGrain
}
