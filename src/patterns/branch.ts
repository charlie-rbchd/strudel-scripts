import type { FeatureContext } from '../feature'

// branch(count, path): plays a cycle of a melody, and then variations of it, each made from the one before, as Bloom by
// Qu-Bit does. For each of them, the path chooses between two changes. So the same path is always the same melody.

const MOST = 16 // branches

const modulo = (x: number, by: number) => ((x % by) + by) % by

// only numbers can move, as they are steps of a scale. Those of a sound say which sample it is.
const stepOf = (value: unknown) => {
  if (typeof value === 'number') return value
  const { n, s } = (value ?? {}) as { n?: unknown; s?: unknown }
  return typeof n === 'number' && s === undefined ? n : undefined
}
const move = (melody: Pattern, to: (step: number) => number) =>
  melody.withValue((value) => {
    const step = stepOf(value)
    if (step === undefined) return value
    return typeof value === 'number' ? to(step) : { ...(value as object), n: to(step) }
  })

// `notes` are those of the cycle that the melody repeats
type Change = (melody: Pattern, notes: Strudel.Hap[]) => Pattern
const higher: Change = (melody) => move(melody, (step) => step + 2)
const fromMiddle: Change = (melody, notes) => {
  const starts = notes.map(({ whole }) => whole!.begin).sort((a, b) => a.valueOf() - b.valueOf())
  const times = starts.filter((time, i) => i === 0 || time.valueOf() > starts[i - 1].valueOf())
  const middle = times[Math.floor(times.length / 2)]
  return middle ? melody.early(middle) : melody
}
const backwards: Change = (melody) => melody.rev()
const upsideDown: Change = (melody, notes) => {
  const steps = notes.map(({ value }) => stepOf(value)).filter((step) => step !== undefined)
  const both = Math.min(...steps) + Math.max(...steps) // so that it stays between the same notes
  return move(melody, (step) => both - step)
}
// for one branch, and for the next, and so on
const CHANGES: [Change, Change][] = [
  [higher, fromMiddle],
  [backwards, upsideDown],
]

export function installBranch(rt: FeatureContext) {
  Pattern.prototype.branch = function (count: unknown, path: unknown = 0) {
    const [counts, paths] = [reify(count), reify(path)]
    const numberAt = (pat: Pattern, cycle: Strudel.Time, controls: Strudel.QueryState['controls']) =>
      Math.round(Number(pat.queryArc(cycle, cycle, controls)[0]?.value) || 0)

    // one cycle, again and again
    const repeat = (cycle: number) =>
      new Pattern((state) =>
        state.span.spanCycles.flatMap((span) => {
          const by = Math.floor(span.begin.valueOf()) - cycle
          return this.query(state.setSpan(span.withTime((t) => t.sub(by)))).map((hap) =>
            hap.withSpan((s) => s.withTime((t) => t.add(by))),
          )
        }),
      )

    return new Pattern((state) =>
      state.span.spanCycles.flatMap((span) => {
        const { controls } = state
        const start = span.begin.sam()
        const cycle = start.valueOf()
        const branches = Math.min(MOST, Math.max(0, numberAt(counts, start, controls)))
        const place = modulo(cycle, branches + 1)
        const round = (cycle - place) / (branches + 1)
        // one path for all of them, and the next cycle of the melody for the next round
        let choices = modulo(numberAt(paths, start.sub(place), controls), 2 ** branches)
        let melody = repeat(round)
        for (let i = 0; i < place; i++) {
          const notes = melody.queryArc(0, 1, controls).filter((hap) => hap.whole && hap.hasOnset())
          melody = CHANGES[i % CHANGES.length][choices % 2](melody, notes)
          choices = Math.floor(choices / 2)
        }
        return melody.query(state.setSpan(span))
      }),
    )
  }
  rt.onCleanup(() => Reflect.deleteProperty(Pattern.prototype, 'branch'))
}
