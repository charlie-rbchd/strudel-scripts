import type { FeatureContext } from '../feature'
import { isControls } from '../shared/controls'
import * as strudel from '../shared/strudel'

// played(): the notes that you play yourself, on whatever there is to play them with. What that is only calls press() and
// release(), so the letters of the keyboard and a MIDI controller are the same to it.
//
// Strudel wants to know how long a note is when it starts. So each one starts as a long one, and ends early: its envelope
// fades from where it is, and its sound stops after that.

const LONGEST = 16 // seconds
const RELEASE = 0.01 // seconds, as Strudel's synths have without one
const SMALL = 1e-6 // cycles, to keep fractions short

export interface Player {
  press(key: string, note: number, velocity?: number): void // `key` is what is held, and velocity goes from 0 to 1
  release(key: string): void
  releaseAll(): void
}

interface Note {
  id: number
  at: number // the cycle it starts on
  start: number // the audio time of that
  cycles: number
  value: Record<string, unknown>
  isReleased: boolean
  sounds: [handle: Strudel.SoundHandle, release: number][] // one for each note of a chord
}

export function installPlayer(rt: FeatureContext): Player {
  let notes: Note[] = []
  let count = 0
  const held = new Map<string, Note>()

  const end = ({ start }: Note, [handle, release]: Note['sounds'][number]) => {
    const { node } = handle
    const at = Math.max(node.context.currentTime, start + 0.005)
    if (node instanceof GainNode) {
      if (node.gain.cancelAndHoldAtTime) node.gain.cancelAndHoldAtTime(at)
      else node.gain.cancelScheduledValues(at).setValueAtTime(node.gain.value, at)
      node.gain.setTargetAtTime(0, at, release / 5) // a ramp would start from the last change, not from now
    }
    handle.stop(at + release + 0.01)
  }

  const unwatch = new Map<string, (() => void) | undefined>()
  const watch = (v: Record<string, unknown>) => {
    const name = [v.bank, v.s ?? 'triangle'].filter(Boolean).join('_')
    if (unwatch.has(name)) return
    const undo = strudel.watchSound(name, 'played', (value, handle) => {
      if (!isControls(value)) return
      const note = notes.find(({ id }) => id === value.playedid)
      if (!note) return
      const sound: Note['sounds'][number] = [handle, Math.max(RELEASE, Number(value.release) || 0)]
      note.sounds.push(sound)
      if (note.isReleased) end(note, sound) // it was let go before the sound was ready
    })
    if (undo) unwatch.set(name, undo)
  }

  const press = (key: string, note: number, velocity?: number) => {
    release(key)
    const s = strudel.scheduler()
    if (!s) return
    const cycle = strudel.soonest(s)
    const at = Math.ceil(cycle / SMALL + 0.5) * SMALL // clearly after it, also as a fraction
    const id = ++count
    const one: Note = {
      id,
      at,
      start: strudel.heardAt(s, at),
      cycles: LONGEST * s.cps,
      value: { note, ...(velocity === undefined ? {} : { velocity }), playedid: id },
      isReleased: false,
      sounds: [],
    }
    notes = [...notes.filter((other) => one.start - other.start < LONGEST && other.at <= at), one]
    held.set(key, one)
    strudel.playMissed(s, cycle, (hap) => {
      if (!isControls(hap.value) || hap.value.playedid !== id) return false
      watch(hap.value)
      return true
    })
  }
  const release = (key: string) => {
    const note = held.get(key)
    if (!note) return
    held.delete(key)
    note.isReleased = true
    note.sounds.forEach((sound) => end(note, sound))
  }

  globalThis.played = () =>
    new Pattern(({ span }) =>
      notes
        .filter(({ at }) => at >= span.begin.valueOf() && at < span.end.valueOf())
        .flatMap(({ at, cycles, value }) =>
          reify(value)
            .queryArc(0, 1)
            .map((hap) => {
              const moved = hap.withSpan((whole) =>
                whole.withTime((time) => (time === whole.begin ? time.add(at) : time.add(at + cycles - 1))),
              )
              return Object.assign(moved, { part: moved.whole })
            }),
        ),
    )
  const releaseAll = () => [...held.keys()].forEach(release)
  rt.onCleanup(() => {
    releaseAll()
    unwatch.forEach((undo) => undo?.())
    Reflect.deleteProperty(globalThis, 'played')
  })
  return { press, release, releaseAll }
}

declare global {
  var played: () => Pattern
}
