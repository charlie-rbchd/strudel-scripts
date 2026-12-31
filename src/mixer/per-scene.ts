import type { FeatureContext } from '../feature'
import type { Landing, State } from './state'
import type { Fills } from './fills'
import { defineMethod } from '../shared/define-method'

const LASTS = 1 // cycles
const HISTORY = 16 // landings

// perScene(): one cycle of a pattern for each scene that you arrive in, from where it lands, and nothing after that
// The first scene plays the first cycle, the next one the second. Where a scene lands is decided as the scheduler gets
// there: it asks for events before they are heard, so a change that waits for its boundary is known in time. One that
// applies at once is only known afterwards, and plays from the next slot of the fill grid.
export function createPerScene({ rt, M, fills }: { rt: FeatureContext; M: State; fills: Fills }) {
  const last = { begin: 0, t: -Infinity } // when the scheduler asked
  let announced: { scene: number; at: number } | null = null // it is about to land, and has its sound

  // the scene that lands between two cycles, if there is one
  const upcoming = (isInside: (cycle: number) => boolean) => {
    const { staged, morph } = M
    const queued = staged?.restore?.scene ?? staged?.scene
    if (staged && staged.at !== null && queued && isInside(staged.at)) return { scene: queued, at: staged.at }
    const isReplaced = staged?.params && staged.at !== null && staged.at <= (morph?.end ?? 0)
    if (!morph || morph.landed || isReplaced || !isInside(morph.end)) return null
    return { scene: morph.scene, at: morph.end }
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

    if (announced && !M.arrived && from > announced.at + 1) announced = null // it was cancelled
    if (M.arrived && announced?.scene === M.scene) {
      M.arrived = false
      announced = null
    }
    if (M.arrived) {
      const steps = fills.steps()
      // the fader waits for the mutes that come with it
      const at =
        M.fader && M.staged && M.staged.at !== null
          ? time(M.staged.at)
          : time(Math.ceil(from * steps - 1e-9)).div(steps)
      if (isInside(at.valueOf())) {
        land(at)
        M.arrived = false
      }
    }
    const next = upcoming(isInside)
    if (!next || next.scene === M.scene || next.at === announced?.at) return
    land(time(next.at))
    announced = next
  }
  // the whole code, before any track is asked
  const decide = (pat: Pattern): Pattern =>
    new Pattern((state) => {
      if (state.controls?.cyclist) decideIn(state.span.begin, state.span.end)
      return pat.query(state)
    })

  // the one that plays on a cycle
  const landingAt = (cycle: number) => {
    const landing = M.landings.filter(({ at }) => at.valueOf() <= cycle).at(-1)
    return landing && cycle < landing.at.valueOf() + LASTS ? landing : null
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
              h.withSpan((s) => s.withTime((t) => t.add(by).add(late))),
            )
          })
      }),
    )
  })

  return { decide, apply }
}

export type PerScene = ReturnType<typeof createPerScene>
