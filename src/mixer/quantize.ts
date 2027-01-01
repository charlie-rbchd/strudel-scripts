import type { FeatureContext } from '../feature'
import type { State } from './state'
import type { Mix, Mixer } from './types'
import type { MixStore } from './mix-store'
import type { Prefs } from './prefs'
import { heardAt, heardNow, scheduler } from '../shared/strudel'
import { glideAt, morphOf } from './morph'

type LandHook = (time: number) => void

export const CYCLES = [0, 1, 2, 4, 8] // that alt+B goes through, 0 = off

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
  const following = (cycles: number) => CYCLES[(CYCLES.indexOf(cycles) + 1) % CYCLES.length]
  const landFns: LandHook[] = []
  let queried = 0 // the cycle up to which the scheduler has asked for events
  let reading: Mix | null = null // the mix for the events being queried
  let before: { mix: Mix; at: number } | null = null // what a change replaced, until the change is heard

  // the cycle up to which events are decided. Only while it plays.
  const decided = () => scheduler()!.lastEnd ?? queried // Strudel's synced scheduler has no lastEnd

  const active = () => M.launchQuant > 0 && !!scheduler()
  // the first boundary the scheduler has not reached
  const next = () => Math.ceil(decided() / M.launchQuant) * M.launchQuant

  const landsAt = () => M.staged?.at ?? null
  // cycles until the queued changes are heard, or null when nothing is waiting
  const remaining = () => {
    const s = scheduler()
    const at = landsAt()
    return s && at !== null ? Math.max(0, (heardAt(s, at) - s.getTime()) * s.cps) : null
  }

  const landed = (time: number) => landFns.forEach((fn) => fn(time))
  const land = () => {
    const at = landsAt()
    if (at === null) return
    const s = scheduler()
    if (s && decided() <= at) return
    const time = s ? heardAt(s, at) : 0 // stopped: right away
    if (s) before = { mix: M.live, at }
    store.apply()
    landed(time)
  }
  const forget = () => {
    const s = scheduler()
    if (before && (!s || heardNow(s) >= before.at)) before = null
  }
  const timer = setInterval(() => {
    land()
    forget()
  }, 15)
  rt.onCleanup(() => clearInterval(timer))

  const upcoming = (): Mix => {
    const { muted, soloed, params, presses } = M.staged!
    return { muted, soloed, params: { ...(params ?? M.live.params), ...presses } }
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
  // the mix that is heard on a cycle
  const mixOn = (cycle: number): Mix => {
    const at = landsAt()
    const isUpcoming = at !== null && cycle >= at
    const mix = isUpcoming ? upcoming() : M.live
    const morph = morphOf(M)
    if (!morph || (isUpcoming && M.staged!.params)) return mix
    const gliding = glideAt(morph, M.knobs, mix, cycle)
    return isUpcoming ? { ...gliding, params: { ...gliding.params, ...M.staged!.presses } } : gliding
  }
  // The mix an event should use. Outside of a track, such as in all(), only its own time can tell. What follows the
  // sound instead of being planned ahead, such as the effects of master(), asks for the mix that is heard.
  const mixAt = (time?: Strudel.Time, controls?: Strudel.QueryState['controls']): Mix =>
    reading ??
    (time && controls?.cyclist
      ? mixOn(time.valueOf())
      : time && controls?.heard && before && time.valueOf() < before.at
        ? before.mix
        : M.live)

  // A track's pattern, reading the current mix before the boundary and the queued one after it. During a morph,
  // each event has a mix of its own. The pattern can have its own speed, so events can't tell their time inside
  // of it: ask when they are, and then for each of them separately.
  const track = (pat: Pattern): Pattern =>
    new Pattern((state) => {
      if (!state.controls?.cyclist) return pat.query(state) // drawing code
      const { begin, end } = state.span
      queried = end.valueOf()
      const isInside = (cycle: number) => cycle > begin.valueOf() && cycle < queried
      const cuts = new Map<number, Strudel.Time>()
      const at = landsAt()
      if (at !== null && isInside(at)) cuts.set(at, begin.sub(begin).add(at)) // as an exact fraction
      const morph = morphOf(M)
      if (morph && isInside(morph.end)) cuts.set(morph.end, begin.sub(begin).add(morph.end)) // the scene may change what plays
      if ((morph?.begin ?? Infinity) < queried)
        for (const { whole } of read(mixOn(begin.valueOf()), () => pat.query(state)))
          if (whole && isInside(whole.begin.valueOf())) cuts.set(whole.begin.valueOf(), whole.begin)
      const times = [begin, ...[...cuts].sort(([a], [b]) => a - b).map(([, time]) => time), end]
      return times.slice(0, -1).flatMap((from, i) => {
        const part = cuts.size
          ? state.withSpan((span) => span.withTime((t) => (t === begin ? from : times[i + 1])))
          : state
        return read(mixOn(from.valueOf()), () => pat.query(part))
      })
    })

  Object.assign(mixer, {
    setLaunchQuant(cycles) {
      M.launchQuant = cycles > 0 ? Math.max(1, Math.round(cycles)) : 0
      prefs.save()
      if (landsAt() === null) return
      if (active()) store.landOn(next())
      else store.apply()
    },
    cycleLaunchQuant: () => mixer.setLaunchQuant(following(M.launchQuant)),
  } satisfies Partial<Mixer>)

  return {
    following,
    active,
    decided,
    next,
    land,
    landed,
    remaining,
    mixAt,
    read,
    track,
    onLand: (fn: LandHook) => landFns.push(fn),
  }
}

export type Quantize = ReturnType<typeof createQuantize>
