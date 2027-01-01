import type { FeatureContext } from '../feature'
import type { Landing, State } from './state'
import type { MixStore } from './mix-store'
import type { Gating } from './audio'
import { playMissed, scheduler, soonest } from '../shared/strudel'
import { defineMethod } from '../shared/define-method'

const LASTS = 1 // cycles
const HISTORY = 16 // landings
const SMALL = 1e-6 // cycles, to keep fractions short

// perScene(): one cycle of a pattern for each scene, revert or restore that lands, from there on, and nothing after that
// The first scene plays the first cycle, the next one the second. Where a scene lands is decided as the scheduler gets
// there: it asks for events before they are heard, so a change that waits for its boundary is known in time. One that
// applies at once is only known afterwards, so what the scheduler is past by then is played separately.
export function createPerScene({
  rt,
  M,
  store,
  audio,
}: {
  rt: FeatureContext
  M: State
  store: MixStore
  audio: Gating
}) {
  const last = { begin: 0, t: -Infinity } // when the scheduler asked
  let announced: number | null = null // the cycle on which one is about to land, which has its sound

  // the cycle in this span on which a whole mix lands, if there is one
  const upcoming = (isInside: (cycle: number) => boolean) => {
    const { staged, morph } = M
    const at = staged?.params ? staged.at : null
    if (at !== null && isInside(at)) return at
    const isReplaced = at !== null && at <= (morph?.end ?? 0)
    return morph && !morph.landed && !isReplaced && isInside(morph.end) ? morph.end : null
  }
  const decideIn = (begin: Strudel.Time, end: Strudel.Time) => {
    const now = performance.now()
    const [from, to] = [begin.valueOf(), end.valueOf()]
    if (now - last.t > 1000 || from < last.begin - 1) {
      // stopped: start over
      M.landings = []
      M.arrived = false
      announced = null
    }
    Object.assign(last, { begin: from, t: now })
    const isInside = (cycle: number) => cycle >= from && cycle < to
    const land = (at: Strudel.Time) => {
      M.landings = [...M.landings, { at, n: (M.landings.at(-1)?.n ?? -1) + 1 }].slice(-HISTORY)
    }
    const time = (cycle: number) => begin.sub(begin).add(cycle) // as an exact fraction

    if (announced !== null && !M.arrived && from > announced + 1) announced = null // it was cancelled
    if (M.arrived && announced !== null) {
      M.arrived = false
      announced = null
    }
    if (M.arrived) {
      land(begin)
      M.arrived = false
    }
    const next = upcoming(isInside)
    if (next === null || next === announced) return
    land(time(next))
    announced = next
  }
  // the whole code, before any track is asked
  const decide = (pat: Pattern): Pattern =>
    new Pattern((state) => {
      if (state.controls?.cyclist) decideIn(state.span.begin, state.span.end)
      return pat.query(state)
    })

  store.onArrive(() => {
    const s = scheduler()
    if (!s || announced !== null) return
    audio.sync() // the scene may unmute it
    const cycle = Math.ceil(soonest(s) / SMALL) * SMALL
    playMissed(s, cycle, (hap) => !!hap.context?.perScene && hap.context.perScene === M.landings.at(-1))
  })

  // the one that plays on a cycle
  const landingAt = (cycle: number) => {
    const landing = M.landings.filter(({ at }) => at.valueOf() <= cycle).at(-1)
    return landing && cycle < landing.at.add(LASTS).valueOf() ? landing : null
  }
  const split = (span: Strudel.TimeSpan) => {
    const { begin, end } = span
    const edges = M.landings
      .flatMap(({ at }) => [at, at.add(LASTS)])
      .filter((t) => t.valueOf() > begin.valueOf() && t.valueOf() < end.valueOf())
      .sort((a, b) => a.valueOf() - b.valueOf())
    return [begin, ...edges].map((from, i) => ({
      span: span.withTime((t) => (t === begin ? from : (edges[i] ?? end))),
      landing: landingAt(from.valueOf()),
    }))
  }
  // A pattern can have its own speed, so perScene() can't tell its time inside of a track
  let playing: { landing: Landing | null } | null = null
  const apply = (pat: Pattern): Pattern =>
    new Pattern((state) => {
      if (!state.controls?.cyclist) return pat.query(state)
      return split(state.span).flatMap(({ span, landing }) => {
        playing = { landing }
        try {
          return pat.query(state.setSpan(span))
        } finally {
          playing = null
        }
      })
    })

  defineMethod(rt, 'perScene', function () {
    return new Pattern((state) =>
      (playing ? [{ span: state.span, ...playing }] : split(state.span)).flatMap(({ span, landing }) => {
        if (!landing) return []
        const late = landing.at.sub(landing.at.sam()) // it can land within a cycle
        return span
          .withTime((t) => t.sub(late))
          .spanCycles.flatMap((cycle) => {
            const by = cycle.begin.sam().sub(landing.n)
            const there = cycle.withTime((t) => t.sub(by))
            return this.query(state.setSpan(there)).map((h) =>
              Object.assign(
                h.withSpan((s) => s.withTime((t) => t.add(by).add(late))),
                { context: { ...h.context, perScene: landing } },
              ),
            )
          })
      }),
    )
  })

  return { decide, apply }
}

export type PerScene = ReturnType<typeof createPerScene>
