import * as strudel from '../shared/strudel'
import { type GridNote, nameOf, type Phrase, tidy } from './notation'

// Records what you play, in one of two ways. Live, it goes around over some cycles, and each round adds to it. By step, each
// note or chord is the next step, however long you take for it. Nothing in here knows what the notes are played on.

const FINEST = 32 // straight steps in a cycle
const LONGEST = 16 // cycles

interface LiveNote {
  key: string
  at: number // cycle
  cycles: number | null // null while it is held
  note: number
  velocity: number
}
interface Step {
  notes: { note: number; velocity: number }[]
  length: number // steps
}
// a note that repeats, but not in the round before this cycle
type Repeated = GridNote & { after: number }

// how long a step is: as chosen, two thirds of that, or whatever makes all of them fit in a cycle
export type Timing = 'fit' | 'straight' | 'triplets'

export function createNoteRecorder() {
  let kind: 'live' | 'steps' | null = null
  let size = 16 // straight steps in a cycle
  let isTriplets = false
  let fits = false // only by step, as live notes are where you play them
  let cycles = 4
  let live: LiveNote[] = []
  let steps: Step[] = []
  let open: Step | null = null // gets the notes until all keys are let go
  const held = new Set<string>()
  let kept: { notes: Repeated[]; steps: number; grid: number } | null = null // goes on after the recording

  // the cycle that reaches your ears, since that is what you play along with
  const now = () => {
    const s = strudel.scheduler()
    return s ? strudel.cycleAt(s, s.getTime() - (strudel.audioController()?.audioContext.outputLatency || 0)) : null
  }

  const coarsest = () => (isTriplets ? 2 : 1) // as three steps have to fit in a cycle
  const sizeNow = () => Math.max(size, coarsest())
  const gridNow = () => (isTriplets ? 1.5 : 1) * sizeNow() // steps in a cycle
  const isFit = () => fits && kind !== 'live'

  // it is rounded here and not as you play, so the grid and the length can still change
  const ofLive = () => {
    const grid = gridNow()
    const total = cycles * grid
    const notes = live.map(({ at, cycles: lasts, note, velocity }): Repeated => {
      const step = Math.round(at * grid)
      const length = lasts === null ? 1 : Math.max(1, Math.round((at + lasts) * grid) - step)
      const after = (step + total / 2) / grid // you just heard it
      return { step: ((step % total) + total) % total, length, note: nameOf(note), velocity, after }
    })
    return { notes, steps: total, grid }
  }
  const ofSteps = () => {
    let at = 0
    const notes = steps.flatMap(({ notes, length }) => {
      const step = at
      at += length
      return notes.map(({ note, velocity }) => ({ step, length, note: nameOf(note), velocity, after: -Infinity }))
    })
    return { notes, steps: at, grid: isFit() ? at : gridNow() }
  }
  const phrase = () => (kind === 'live' ? ofLive() : ofSteps())
  const clear = () => {
    live = []
    steps = []
    open = null
    kind = null
  }

  return {
    kind: () => kind,
    start(next: 'live' | 'steps') {
      clear()
      kept = null
      kind = next
    },
    press(key: string, note: number, velocity = 1) {
      held.add(key)
      if (kind === 'live') {
        const at = now()
        if (at !== null) live.push({ key, at, cycles: null, note, velocity })
      } else if (kind === 'steps') {
        if (!open) steps.push((open = { notes: [], length: 1 }))
        open.notes.push({ note, velocity })
      }
    },
    release(key: string) {
      held.delete(key)
      if (!held.size) open = null
      const note = live.find((x) => x.key === key && x.cycles === null)
      if (note) note.cycles = Math.max(0, (now() ?? note.at) - note.at)
    },
    // the next step is a rest, or the one that you hold gets longer
    rest() {
      if (open) open.length++
      else if (kind === 'steps') steps.push({ notes: [], length: 1 })
    },
    undo() {
      if (kind === 'live') live.pop()
      else steps.pop()
      open = null
    },
    setTiming(timing: Timing) {
      if (timing === 'fit' && kind === 'live') return
      fits = timing === 'fit'
      if (!fits) isTriplets = timing === 'triplets'
    },
    // the steps get longer or shorter, and have a length of their own again
    changeGrid(by: 1 | -1) {
      size = Math.min(FINEST, Math.max(coarsest(), sizeNow() * 2 ** by))
      fits = false
    },
    changeCycles(by: 1 | -1) {
      cycles = Math.min(LONGEST, Math.max(1, cycles * 2 ** by))
    },
    settings: () => {
      const taken = steps.reduce((sum, { length }) => sum + length, 0)
      const timing: Timing = isFit() ? 'fit' : isTriplets ? 'triplets' : 'straight'
      return { size: sizeNow(), timing, cycles, notes: live.length, step: taken + (open ? 0 : 1), isOpen: !!open }
    },
    // ends it. What it returns is null without notes, and repeats until forget().
    finish(): Phrase | null {
      const done = phrase()
      clear()
      if (!done.notes.length) return null
      kept = done
      return done
    },
    cancel: clear,
    forget() {
      if (!kind) kept = null
    },
    // the notes that start between two cycles, of what goes around
    repeated(begin: number, end: number) {
      const loop = kind === 'live' ? ofLive() : kept
      if (!loop) return []
      const { notes, steps, grid } = loop
      const after = new Map(notes.map((x) => [`${x.step} ${x.note}`, x.after]))
      return tidy({ notes, steps, grid }).notes.flatMap((x) => {
        const until = after.get(`${x.step} ${x.note}`) ?? -Infinity
        // only that round, as the cycles start from 0 again when the music does
        const isHeard = (cycle: number) => cycle <= until && cycle > until - steps / grid
        const from = Math.ceil((begin * grid - x.step) / steps - 1e-9)
        const found: (GridNote & { grid: number })[] = []
        for (let n = from; (x.step + n * steps) / grid < end; n++) {
          const step = x.step + n * steps
          if (!isHeard(step / grid)) found.push({ ...x, step, grid })
        }
        return found
      })
    },
  }
}

export type NoteRecorder = ReturnType<typeof createNoteRecorder>
