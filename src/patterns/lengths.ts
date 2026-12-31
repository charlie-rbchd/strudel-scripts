import type { FeatureContext } from '../feature'
import { stepAfter } from './steps'

// lengths(cycles): the steps of a pattern one after the other, each as long as the next value says. So where a note
// starts depends on all those before it. They are kept once they are known, so that a knob only changes the next ones.

const SHORTEST = 1 / 64 // cycles
const KEEPS = 64 // cycles

interface Step {
  begin: Strudel.Time
  end: Strudel.Time
  notes: Strudel.Hap[]
}

// the steps of a pattern in turn, whatever their rhythm. A signal has none, and gives its value at the time.
function inTurn(pattern: Pattern) {
  let last = -Infinity
  return (time: Strudel.Time, controls: Strudel.QueryState['controls']) => {
    const now = pattern.queryArc(time, time, controls)
    if (now.some((hap) => !hap.whole)) return now
    const step = stepAfter(pattern, last, controls)
    if (step) last = step.at
    return step?.notes
  }
}

export function installLengths(rt: FeatureContext) {
  Pattern.prototype.lengths = function (cycles: unknown) {
    const lengths = reify(cycles)
    const start = () => ({ steps: [] as Step[], since: 0, nextNotes: inTurn(this), nextLength: inTurn(lengths) })
    let line = start()

    return new Pattern(({ span, controls }) => {
      const [from, to] = [span.begin.valueOf(), span.end.valueOf()]
      if (from < line.since) line = start()
      const { steps, nextNotes, nextLength } = line
      const zero = span.begin.sub(span.begin)
      let begin = steps.at(-1)?.end ?? zero
      while (begin.valueOf() <= to) {
        const notes = nextNotes(begin, controls)
        const length = nextLength(begin, controls)
        if (!notes || !length) break
        // not as a sum of fractions, which get longer and longer with random lengths
        const end = zero.add(begin.valueOf() + Math.max(SHORTEST, Number(length[0].value) || 0))
        steps.push({ begin, end, notes })
        begin = end
      }
      // the first one that is still needed
      const first = steps.findIndex(({ end }) => end.valueOf() > to - KEEPS)
      if (first > 0) line.since = steps.splice(0, first).at(-1)!.end.valueOf()

      return steps
        .filter(({ begin, end }) => end.valueOf() > from && (begin.valueOf() < to || begin.valueOf() === from))
        .flatMap(({ begin, end, notes }) => {
          const between = (first: Strudel.Time, last: Strudel.Time) => {
            const times = [first, last]
            return span.withTime(() => times.shift()!)
          }
          const whole = between(begin, end)
          const part = between(begin.valueOf() > from ? begin : span.begin, end.valueOf() < to ? end : span.end)
          return notes.map((hap) =>
            Object.assign(
              hap.withValue((value) => value),
              { whole, part },
            ),
          )
        })
    })
  }
  rt.onCleanup(() => Reflect.deleteProperty(Pattern.prototype, 'lengths'))
}
