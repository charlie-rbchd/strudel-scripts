import type { State } from './state'
import type { KnobSpec, Mix, Mixer } from './types'
import type { MixStore } from './mix-store'
import type { Evaluation } from './evaluation'
import type { Quantize } from './quantize'
import type { LiveKnobs } from './live-knobs'
import { clamp01, posIn, valIn } from '../shared/range'
import { FADER, hasFader, isFaderSelected, selectFader } from './fader'

// the closest value that the knob can have
export const snapTo = ({ min, max, step }: KnobSpec, v: number) =>
  step ? Math.min(max, min + Math.round((v - min) / step) * step) : v

// Knobs: knob(), knobLink(), dial math, grouping, selection
export function createKnobs({
  M,
  mixer,
  store,
  evaluation,
  quantize,
  liveKnobs,
}: {
  M: State
  mixer: Mixer
  store: MixStore
  evaluation: Evaluation
  quantize: Quantize
  liveKnobs: Pick<LiveKnobs, 'mark'>
}) {
  const toPos = (n: string, v: number) => posIn(M.knobs[n], v)
  const snap = (n: string, v: number) => snapTo(M.knobs[n], v)
  const fromPos = (n: string, p: number) => snap(n, valIn(M.knobs[n], p))

  const def = (n: string) => M.knobs[n]?.def
  const live = (n: string) => M.pressed[n] ?? M.live.params[n] ?? def(n)
  const saved = (n: string) => M.saved.params[n] ?? def(n)

  // groups are the part of the name before the first dot, matched to track keys exactly
  const trackOf = (g: string | null) => (g !== null && M.tracks.includes(g) ? g : null)
  const groupOf = (n: string) => {
    const i = n.indexOf('.')
    return i > 0 ? n.slice(0, i) : null
  }
  const short = (n: string) => {
    const i = n.indexOf('.')
    return i > 0 ? n.slice(i + 1) : n
  }
  // groups in track order, then other prefixes in order of appearance, then global
  const groups = () => {
    const by = new Map<string | null, string[]>()
    Object.keys(M.knobs).forEach((n) => {
      const g = groupOf(n)
      if (!by.has(g)) by.set(g, [])
      by.get(g)!.push(n)
    })
    const first = [...by.keys()]
    const rank = (g: string | null) => {
      const t = trackOf(g)
      return g === null ? 1e6 : t ? M.tracks.indexOf(t) : 1000 + first.indexOf(g)
    }
    return [...first].sort((a, b) => rank(a) - rank(b)).map((g) => ({ group: g, names: by.get(g)! }))
  }
  const order = () => groups().flatMap((g) => g.names) // also on screen: from left to right, and down in each group
  // without the fader, the one that was selected before it
  const selected = () => {
    const name = M.selected === FADER ? M.lastKnob : M.selected
    return name !== null && M.knobs[name] ? name : (order()[0] ?? null)
  }

  // knobs the code no longer declares are dropped once an evaluation has finished
  let seen = new Set<string>()
  const drop = (n: string) => {
    delete M.knobs[n]
    delete M.pressed[n]
    store.dropParam(n)
  }
  evaluation.onStart(() => {
    seen = new Set()
    M.links.length = 0
  })
  const others = (names: Set<string>) => Object.keys(M.knobs).filter((n) => !names.has(n))
  const declared = () => ({ knobs: { ...M.knobs }, links: [...M.links] })
  let playing = declared() // by the last evaluation that worked
  evaluation.onSettled(() => {
    others(seen).forEach(drop)
    playing = declared()
  })
  evaluation.onFailed(() => {
    // their values stay, for when the code works: after a reload, that is all there is of them
    others(new Set(Object.keys(playing.knobs))).forEach((n) => delete M.knobs[n])
    Object.assign(M.knobs, playing.knobs) // the code may have changed a range before its error
    M.links.splice(0, Infinity, ...playing.links)
  })

  globalThis.knob = (name, defaultValue, min = 0, max = defaultValue * 2 || 1, curve = 'lin') => {
    const step = typeof curve === 'number' && curve > 0 ? curve : undefined
    if (step) curve = 'lin'
    if (curve !== 'lin' && curve !== 'log') {
      console.warn('knob ' + name + ': unknown curve "' + curve + '", using linear')
      curve = 'lin'
    }
    if (curve === 'log' && (min <= 0 || max <= 0)) {
      console.warn('knob ' + name + ': log curve needs min > 0, using linear')
      curve = 'lin'
    }
    seen.add(name)
    M.knobs[name] = { def: defaultValue, min, max, curve, ...(step && { step }) }
    const read = (mix: Mix) => M.pressed[name] ?? mix.params[name] ?? defaultValue
    return liveKnobs.mark(
      signal((time, controls) => read(quantize.mixAt(time, controls))),
      name,
      read,
    )
  }

  globalThis.knobLink = (leader, min, max, curve = 'lin', label) => {
    if (curve !== 'lin' && curve !== 'log') curve = 'lin'
    if (curve === 'log' && (min <= 0 || max <= 0)) {
      console.warn('knobLink ' + leader + ': log curve needs min > 0 and max > 0, using linear')
      curve = 'lin'
    }
    const spec = { min, max, curve }
    const n = M.links.filter((l) => l.leader === leader).length + 1
    M.links.push({ leader, label: label ?? leader + '.' + n, ...spec })
    const read = (mix: Mix) => {
      const lead = M.knobs[leader]
      return lead ? valIn(spec, posIn(lead, M.pressed[leader] ?? mix.params[leader] ?? lead.def)) : min
    }
    return liveKnobs.mark(
      signal((time, controls) => read(quantize.mixAt(time, controls))),
      leader + '>' + n,
      read,
    )
  }

  // to the previous or next knob, or the fader. Knobs with the same `first` count as one, which that stands for.
  const select = (dir: number, first = (name: string) => name) => {
    const names = [...order().filter((n) => first(n) === n), ...(hasFader(M) ? [FADER] : [])]
    if (!names.length) return
    const name = selected()
    const i = Math.max(0, names.indexOf(isFaderSelected(M) || name === null ? FADER : first(name)))
    const next = names[(i + dir + names.length) % names.length]
    if (next === names[i]) return
    if (next === FADER) selectFader(M)
    else M.selected = next
  }

  Object.assign(mixer, {
    set: store.setParam,
    nudge(name, d) {
      if (!M.knobs[name]) return
      const { min, max } = M.knobs[name]
      mixer.set(name, snap(name, Math.min(max, Math.max(min, live(name) + d))))
    },
    nudgePos(name, dp) {
      if (!M.knobs[name]) return
      const { min, max, step } = M.knobs[name]
      const now = live(name)
      const next = fromPos(name, clamp01(toPos(name, now) + dp))
      // at least a whole step, or a small move would snap back
      const least = step ? snap(name, Math.min(max, Math.max(min, now + Math.sign(dp) * step))) : next
      mixer.set(name, dp > 0 ? Math.max(next, least) : Math.min(next, least))
    },
    selectKnob: (dir) => select(dir),
  } satisfies Partial<Mixer>)

  return { clamp01, valIn, toPos, fromPos, def, live, saved, trackOf, groupOf, short, groups, order, selected, select }
}

export type Knobs = ReturnType<typeof createKnobs>
