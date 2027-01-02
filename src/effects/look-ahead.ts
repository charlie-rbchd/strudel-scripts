import { isControls, type Controls } from '../shared/controls'

const AHEAD = 8 // cycles
const STEP = 1 / 4 // cycle that it asks for at once
const MOST = 4 // milliseconds at a time, as a pattern with many tracks can take long

// Goes through the events that are still to come, a little each time it is called, so that an effect can be there before
// it is used. jam() has one for the notes that you may play.
export function createLookAhead() {
  let pattern: Pattern | undefined
  let next = 0 // the cycle up to which it has looked
  let isDone = false
  // `now` is a cycle. Returns true once it has seen all of the next cycles of a new pattern.
  return function look(pat: Pattern, now: number, see: (v: Controls) => void) {
    if (pat !== pattern) isDone = false
    if (pat !== pattern || next < now || next > now + AHEAD + 1) next = Math.floor(now) // or it started again
    pattern = pat
    for (const end = performance.now() + MOST; next < now + AHEAD && performance.now() < end;) {
      const from = next
      next += STEP // also when this throws, so that it goes on after an error in the pattern
      for (const { value } of pat.queryArc(from, next, { ahead: true })) if (isControls(value)) see(value)
    }
    isDone ||= next >= now + AHEAD
    return isDone
  }
}
