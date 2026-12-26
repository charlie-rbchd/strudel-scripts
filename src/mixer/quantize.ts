import type { FeatureContext } from '../feature'
import type { State } from './state'
import type { Mix, Mixer } from './types'
import type { MixStore } from './mix-store'
import type { Prefs } from './prefs'
import { heardAt, scheduler } from '../shared/strudel'

type LandHook = (time: number) => void

// Quantize: queued changes land on a multiple of some cycles
// The scheduler asks for events up to 0.3 s before they are heard. So from the moment it reaches
// the cycle a change lands on, events are given the mix they will be heard with, and once it is
// past that cycle the change is applied, with the audio time at which it should be heard.
export function createQuantize({
  rt,
  M,
  mixer,
  store,
  prefs,
}: {
  rt: FeatureContext
  M: State
  mixer: Mixer
  store: MixStore
  prefs: Prefs
}) {
  const CYCLES = [0, 1, 2, 4, 8] // 0 = off
  const landFns: LandHook[] = []
  let queried = 0 // the cycle up to which the scheduler has asked for events
  let reading: Mix | null = null // the mix for the events being queried

  const decided = (s: Strudel.Scheduler) => s.lastEnd ?? queried // Strudel's synced scheduler has no lastEnd

  const active = () => M.launchQuant > 0 && !!scheduler()
  // the first boundary the scheduler has not reached
  const next = () => Math.ceil(decided(scheduler()!) / M.launchQuant) * M.launchQuant

  const landsAt = () => M.staged?.at ?? null
  // cycles until the queued changes are heard, or null when nothing is waiting
  const remaining = () => {
    const s = scheduler()
    const at = landsAt()
    return s && at !== null ? Math.max(0, (heardAt(s, at) - s.getTime()) * s.cps) : null
  }

  const land = () => {
    const at = landsAt()
    if (at === null) return
    const s = scheduler()
    if (s && decided(s) <= at) return
    const time = s ? heardAt(s, at) : 0 // stopped: right away
    store.apply()
    landFns.forEach((fn) => fn(time))
  }
  const timer = setInterval(land, 15)
  rt.onCleanup(() => clearInterval(timer))

  const upcoming = (): Mix => {
    const { muted, soloed, params } = M.staged!
    return { muted, soloed, params: params ?? M.live.params }
  }
  const read = <T>(mix: Mix, fn: () => T): T => {
    const before = reading
    reading = mix
    try {
      return fn()
    } finally {
      reading = before
    }
  }
  // the mix an event should use. Outside of a track, such as in all(), only its own time can tell.
  const mixAt = (time?: Strudel.Time, controls?: Strudel.QueryState['controls']): Mix => {
    if (reading) return reading
    const at = landsAt()
    return at !== null && time && controls?.cyclist && time.valueOf() >= at ? upcoming() : M.live
  }

  // a track's pattern, reading the current mix before the boundary and the queued one after it
  const track = (pat: Pattern): Pattern =>
    new Pattern((state) => {
      if (!state.controls?.cyclist) return pat.query(state) // drawing code
      const { begin, end } = state.span
      queried = end.valueOf()
      const at = landsAt()
      if (at === null || queried <= at) return read(M.live, () => pat.query(state))
      if (begin.valueOf() >= at) return read(upcoming(), () => pat.query(state))
      const boundary = begin.sub(begin).add(at) // as an exact fraction
      const before = state.withSpan((span) => span.withTime((t) => (t === end ? boundary : t)))
      const after = state.withSpan((span) => span.withTime((t) => (t === begin ? boundary : t)))
      return [...read(M.live, () => pat.query(before)), ...read(upcoming(), () => pat.query(after))]
    })

  Object.assign(mixer, {
    setLaunchQuant(cycles) {
      M.launchQuant = cycles > 0 ? Math.max(1, Math.round(cycles)) : 0
      prefs.save()
      if (landsAt() === null) return
      if (active()) store.landOn(next())
      else store.apply()
    },
    cycleLaunchQuant: () => mixer.setLaunchQuant(CYCLES[(CYCLES.indexOf(M.launchQuant) + 1) % CYCLES.length]),
  } satisfies Partial<Mixer>)

  return { active, next, land, remaining, mixAt, read, track, onLand: (fn: LandHook) => landFns.push(fn) }
}

export type Quantize = ReturnType<typeof createQuantize>
