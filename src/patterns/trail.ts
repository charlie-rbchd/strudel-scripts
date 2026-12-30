import type { FeatureContext } from '../feature'

// trail(count, change): each step sounds together with those before it, as with an analog shift register whose outputs
// each have an oscillator. It counts steps, not time: the notes that start together are one, and a rest is none.

const MOST = 8 // steps, when a pattern or a knob says how many
const LOOK_BACK = 32 // cycles, at most, for the earlier steps
const SMALL = 1e-6 // cycles

type Change = (pattern: Pattern, index: number) => Pattern

const startOf = (hap: Strudel.Hap) => hap.whole!.begin.valueOf()
const lengthOf = ({ whole }: Strudel.Hap) => whole!.end.valueOf() - whole!.begin.valueOf()

export function installTrail(rt: FeatureContext) {
  Pattern.prototype.trail = function (count: unknown, change: Change = (pattern) => pattern) {
    const counts = reify(count)
    const countAt = (time: Strudel.Time, controls: Strudel.QueryState['controls']) =>
      Math.round(Number(counts.queryArc(time, time, controls)[0]?.value) || 0)

    // the steps of a cycle, the last first. All that sound together need the same ones, so each query gets them once.
    let known = new Map<number, Strudel.Hap[][]>()
    const stepsIn = (cycle: number, controls: Strudel.QueryState['controls']) => {
      if (!known.has(cycle)) {
        const steps: Strudel.Hap[][] = []
        const notes = this.queryArc(cycle, cycle + 1, controls).filter((hap) => hap.whole && hap.hasOnset())
        for (const note of notes.sort((a, b) => startOf(b) - startOf(a))) {
          const step = steps.at(-1)
          if (step && startOf(step[0]) - startOf(note) < SMALL) step.push(note)
          else steps.push([note])
        }
        known.set(cycle, steps)
      }
      return known.get(cycle)!
    }
    // the notes that started a number of steps before a time. The row is empty when cycle 0 begins.
    const notesBefore = (time: number, steps: number, controls: Strudel.QueryState['controls']) => {
      const last = Math.ceil(time - SMALL) - 1
      const first = Math.max(last - LOOK_BACK + 1, time < 0 ? -Infinity : 0)
      for (let cycle = last; cycle >= first; cycle--) {
        const before = stepsIn(cycle, controls).filter(([note]) => startOf(note) < time - SMALL)
        if (before.length >= steps) return before[steps - 1]
        steps -= before.length
      }
      return []
    }

    // the steps as they were a number of steps ago, in the rhythm of now
    const delayed = (index: number) =>
      new Pattern((state) => {
        const haps = this.query(state).filter(
          (hap) => countAt(hap.whole?.begin ?? hap.part.begin, state.controls) > index,
        )
        if (index === 0) return haps
        const steps = new Map<number, Strudel.Hap>()
        for (const hap of haps) {
          if (!hap.whole) continue // a signal has no steps
          const longest = steps.get(startOf(hap))
          if (!longest || lengthOf(hap) > lengthOf(longest)) steps.set(startOf(hap), hap)
        }
        return [...steps].flatMap(([start, { whole, part }]) =>
          notesBefore(start, index, state.controls).map((note) =>
            Object.assign(
              note.withValue((value) => value),
              { whole, part },
            ),
          ),
        )
      })

    const length = typeof count === 'number' ? Math.round(count) : MOST
    const voices = Array.from({ length: Math.max(0, length) }, (_, index) => change(delayed(index), index))
    return new Pattern((state) => {
      known = new Map()
      return voices.flatMap((voice) => voice.query(state))
    })
  }
  rt.onCleanup(() => Reflect.deleteProperty(Pattern.prototype, 'trail'))
}
