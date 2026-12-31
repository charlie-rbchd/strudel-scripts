import type { FeatureContext } from '../feature'
import { type Word, wordOf } from '../shared/follow'
import * as strudel from '../shared/strudel'
import { type Ears, THRESHOLD } from './ears'

// trigBy('drums', grid, threshold): each hit of a track plays the next step of a pattern.
//
// Strudel plans its notes ahead, and a hit is only known once it is heard. So the pattern remembers when its steps were
// played. What Strudel already asked for since then is asked again, and its notes are played at once. The rest, such as
// an echo by off(), or a step that waits for the grid, is planned as usual.

const SOON = 0.012 // seconds that it takes to start a note
const LOOK_AHEAD = 32 // cycles, at most, for the next step
const REMEMBERS = 32 // cycles
const SMALL = 1e-6 // cycles

const startOf = (hap: Strudel.Hap) => hap.whole!.begin.valueOf()

interface Trig {
  key: string // of the ear that hears its track
  hit(cycle: number): object | undefined // returns what marks its notes
}
interface Trigs {
  playing?: Pattern
  active: Trig[] // in the code that plays
  coming: Trig[] // in the code since then
  count: number // of all there were
}

export function installTrigBy(rt: FeatureContext, ears: Ears) {
  // survives evaluating the prebake again, since what plays goes on
  const trigs = (globalThis.__trigs ??= { playing: strudel.playing(), active: [], coming: [], count: 0 })
  const settle = () => {
    const playing = strudel.playing()
    if (playing === trigs.playing) return
    Object.assign(trigs, { playing, active: trigs.coming, coming: [] })
  }

  Pattern.prototype.trigBy = function (
    track: Word,
    grid: number | Pattern = 0,
    threshold: number | Pattern = THRESHOLD,
  ) {
    settle()
    const [grids, thresholds] = [reify(grid), reify(threshold)]
    const thresholdNow = () => {
      const s = strudel.scheduler()
      const now = s ? strudel.heardNow(s) : 0
      const value = Number(thresholds.queryArc(now, now)[0]?.value ?? THRESHOLD)
      return Number.isFinite(value) ? value : THRESHOLD
    }
    let played: { at: number; step: Strudel.Hap[] }[] = []
    let last = -Infinity // where the pattern is, in cycles of its own
    const next = () => {
      const from = Math.max(0, Math.floor(last))
      for (let cycle = from; cycle < from + LOOK_AHEAD; cycle++) {
        const notes = this.queryArc(cycle, cycle + 1).filter(
          (hap) => hap.whole && hap.hasOnset() && startOf(hap) > last + SMALL,
        )
        if (!notes.length) continue
        const first = Math.min(...notes.map(startOf))
        last = first
        return notes.filter((hap) => startOf(hap) < first + SMALL)
      }
    }

    const key = `trig ${trigs.count++}`
    ears.follow(wordOf(track), 'trigBy', key, thresholdNow)
    trigs.coming.push({
      key,
      hit(cycle) {
        if (cycle < (played.at(-1)?.at ?? 0) - 1) [played, last] = [[], -Infinity] // it started over
        const size = Number(grids.queryArc(cycle, cycle)[0]?.value) || 0
        const at = size > 0 ? Math.ceil(cycle / size - SMALL) * size : Math.ceil(cycle / SMALL) * SMALL
        if (played.some((other) => Math.abs(other.at - at) < SMALL)) return // one step for each place on the grid
        const step = next()
        if (!step) return
        const trig = {}
        const marked = step.map((hap) => {
          const { begin } = hap.whole!
          const moved = hap.withSpan((span) => span.withTime((time) => time.sub(begin).add(at)))
          return Object.assign(moved, { part: moved.whole, context: { ...hap.context, trig } })
        })
        played = [...played.filter((other) => other.at > at - REMEMBERS), { at, step: marked }]
        return trig
      },
    })
    return new Pattern(({ span: { begin, end } }) =>
      played.flatMap(({ step }) =>
        step.filter((hap) => startOf(hap) >= begin.valueOf() && startOf(hap) < end.valueOf()),
      ),
    )
  }

  ears.onHit((key, time) => {
    settle()
    const s = strudel.scheduler()
    if (!s || !trigs.playing || s.lastEnd === undefined) return
    const cycle = strudel.cycleAt(s, Math.max(time, s.getTime() + SOON))
    const marks = trigs.active.filter((trig) => trig.key === key).flatMap((trig) => trig.hit(cycle) ?? [])
    if (!marks.length || cycle >= s.lastEnd) return
    // as Strudel asks for them
    for (const hap of trigs.playing.queryArc(cycle, s.lastEnd, { _cps: s.cps, cyclist: 'cyclist' }))
      if (hap.hasOnset() && marks.includes(hap.context?.trig as object)) strudel.play(s, hap)
  })

  rt.onCleanup(() => {
    Reflect.deleteProperty(Pattern.prototype, 'trigBy')
    if (!rt.reinstalling) Reflect.deleteProperty(globalThis, '__trigs')
  })
}

declare global {
  var __trigs: Trigs | undefined
}
