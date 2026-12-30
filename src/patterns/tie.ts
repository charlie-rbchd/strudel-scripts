import type { FeatureContext } from '../feature'

// tie(): equal notes that follow each other become one long note, as with a tie in sheet music. A note that never
// changes is played again every few cycles, as Strudel needs to know how long it lasts when it starts.

const PHRASE = 4 // cycles. No note goes on from one phrase to the next.
const SMALL = 1e-6 // cycles

interface Note {
  key: string // what has to be equal
  hap: Strudel.Hap // the first step
  begin: Strudel.Time
  end: Strudel.Time
}

const keyOf = (value: unknown) => {
  if (typeof value !== 'object' || value === null) return String(value)
  const { s, n, note, freq } = value as Record<string, unknown>
  return JSON.stringify([s, n, note, freq])
}
const isSame = (a: Strudel.Time, b: Strudel.Time) => Math.abs(a.valueOf() - b.valueOf()) < SMALL
const isBefore = (a: Strudel.Time, b: Strudel.Time) => a.valueOf() < b.valueOf() - SMALL
const startsPhrase = (time: Strudel.Time) =>
  Math.abs(time.valueOf() / PHRASE - Math.round(time.valueOf() / PHRASE)) < SMALL

const toNote = (hap: Strudel.Hap): Note => ({ key: keyOf(hap.value), hap, ...pick(hap.whole!) })
const pick = ({ begin, end }: Strudel.TimeSpan) => ({ begin, end })

// the part of a note that is in a span, as a pattern gives it
function partOf({ hap, begin, end }: Note, span: Strudel.TimeSpan) {
  const between = (from: Strudel.Time, to: Strudel.Time) => {
    const times = [from, to]
    return span.withTime(() => times.shift()!)
  }
  const part = hap.withValue((value) => value)
  part.whole = between(begin, end)
  part.part = between(
    begin.valueOf() > span.begin.valueOf() ? begin : span.begin,
    end.valueOf() < span.end.valueOf() ? end : span.end,
  )
  return part
}
const partsIn = (notes: Note[], span: Strudel.TimeSpan) => {
  const [from, to] = [span.begin.valueOf(), span.end.valueOf()]
  return notes
    .filter(({ begin, end }) => end.valueOf() > from && (begin.valueOf() < to || begin.valueOf() === from))
    .map((note) => partOf(note, span))
}

export function installTie(rt: FeatureContext) {
  Pattern.prototype.tie = function () {
    // What the scheduler was given. When a knob changes the notes, one that would have begun earlier has to start now,
    // and one that plays already can't change anymore.
    let planned: Note[] = []
    let [since, until] = [Infinity, -Infinity]

    return new Pattern((state) => {
      const { span, controls } = state
      const [from, to] = [span.begin.valueOf(), span.end.valueOf()]
      if (from > since - SMALL && to < until + SMALL) return partsIn(planned, span)
      const haps = this.query(state)
      if (haps.some((hap) => !hap.whole)) return haps // a signal has no notes

      const cycles = new Map<number, Note[]>()
      const notesIn = (cycle: number) => {
        if (!cycles.has(cycle)) cycles.set(cycle, this.queryArc(cycle, cycle + 1, controls).map(toNote))
        return cycles.get(cycle)!
      }
      const startOf = (note: Note): Note => {
        let first = note
        while (!startsPhrase(first.begin)) {
          const before = notesIn(Math.floor(first.begin.valueOf() - SMALL)).find(
            ({ key, end }) => key === note.key && isSame(end, first.begin),
          )
          if (!before) break
          first = before
        }
        return first
      }
      const tied = (first: Note): Note => {
        let { end } = first
        while (!startsPhrase(end)) {
          const after = notesIn(Math.floor(end.valueOf() + SMALL)).find(
            ({ key, begin }) => key === first.key && isSame(begin, end),
          )
          if (!after) break
          end = after.end
        }
        return { ...first, end }
      }

      const steps = haps.map(toNote)
      const goesOn = !!controls?.cyclist && Math.abs(from - until) < SMALL
      const notes = goesOn ? planned.filter(({ end }) => end.valueOf() > from - PHRASE) : []
      for (const step of steps) {
        if (goesOn && isBefore(step.begin, span.begin)) continue // it was planned, or began before the knob moved
        const first = goesOn ? step : startOf(step)
        const isThere = notes.some(
          ({ key, begin, end }) => key === first.key && !isBefore(first.begin, begin) && isBefore(first.begin, end),
        )
        if (!isThere) notes.push(tied(first))
      }
      if (controls?.cyclist) {
        planned = notes
        since = goesOn ? Math.max(since, from - PHRASE) : from
        until = to
      }
      return partsIn(notes, span)
    })
  }
  rt.onCleanup(() => Reflect.deleteProperty(Pattern.prototype, 'tie'))
}
