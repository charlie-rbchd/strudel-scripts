import type { FeatureContext } from '../feature'
import { cyclesOf, stepAfter } from './steps'

// lengths(cycles): the steps of a pattern one after the other, each as long as the next value says. So where a note
// starts depends on all those before it. Those that the scheduler was given are kept, so that a knob only changes the
// next ones. Others look further ahead, such as what draws the notes, and theirs can still change. But of the first one
// that looks after an evaluation, what is long past is kept, as counting all of it takes a while late in a set.

const SHORTEST = 1 / 64 // cycles
const KEEPS = 64 // cycles

interface Step {
  begin: Strudel.Time
  end: Strudel.Time
  notes: Strudel.Hap[]
}
interface Line {
  steps: Step[]
  since: number // when the first of them starts
  // where the next step comes from, in the notes and in the lengths
  note: number
  length: number
}

// Gives the next step of a pattern, whatever its rhythm. A signal has none, and gives its value at the time.
// After an evaluation, all the steps since the first cycle are counted at once, so it asks for each cycle only once.
function stepsOf(pattern: Pattern, controls: Strudel.QueryState['controls']) {
  const cycles = cyclesOf(pattern, controls)
  let isSignal = false
  return (last: number, time: Strudel.Time) => {
    const now = isSignal || cycles(Math.floor(time.valueOf())).hasSignal ? pattern.queryArc(time, time, controls) : []
    isSignal = now.some((hap) => !hap.whole)
    return isSignal ? { at: last, notes: now } : stepAfter(cycles, last)
  }
}

export function installLengths(rt: FeatureContext) {
  Pattern.prototype.lengths = function (cycles: unknown) {
    const lengths = reify(cycles)
    const start = (): Line => ({ steps: [], since: 0, note: -Infinity, length: -Infinity })
    let played = start()

    return new Pattern(({ span, controls }) => {
      const [from, to] = [span.begin.valueOf(), span.end.valueOf()]
      const line = from < played.since ? start() : { ...played, steps: [...played.steps] }
      const { steps } = line
      const [nextNote, nextLength] = [stepsOf(this, controls), stepsOf(lengths, controls)]
      const zero = span.begin.sub(span.begin)
      const isFirst = !steps.length
      let begin = steps.at(-1)?.end ?? zero
      while (begin.valueOf() <= to) {
        if (isFirst && steps.length && begin.valueOf() <= from - KEEPS) {
          const step = steps.at(-1)!
          played = { ...line, steps: [step], since: step.begin.valueOf() }
        }
        const step = nextNote(line.note, begin)
        const length = nextLength(line.length, begin)
        if (!step || !length) break
        // not as a sum of fractions, which get longer and longer with random lengths
        const end = zero.add(begin.valueOf() + Math.max(SHORTEST, Number(length.notes[0].value) || 0))
        steps.push({ begin, end, notes: step.notes })
        Object.assign(line, { note: step.at, length: length.at })
        begin = end
      }
      if (controls?.cyclist) {
        const first = steps.findIndex(({ end }) => end.valueOf() > to - KEEPS)
        if (first > 0) line.since = steps.splice(0, first).at(-1)!.end.valueOf()
        played = line
      }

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
