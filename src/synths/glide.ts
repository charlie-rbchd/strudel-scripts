import type { Controls } from '../shared/controls'

// Notes that slide from the one before them. Each note is a sound of its own in Strudel, so this remembers what the
// last ones of each orbit were, and where their pitch was on its way to.
interface Slide {
  hz: number
  cents: number // how far from it the note starts
  speed: number // seconds, time constant
}
interface Chord {
  time: number
  notes: Slide[]
}

export function createGlide() {
  const REMEMBERED = 8 // more than one, since layers of a pattern can be planned out of order
  const orbits = new Map<unknown, Chord[]>()

  // Has to be called for every note, also those without glide, as the next one can slide from it
  // `length` is how long the note is, in seconds
  return (param: AudioParam, v: Controls, hz: number, time: number, length: number) => {
    let chords = orbits.get(v.orbit) ?? []
    if ((chords.at(-1)?.time ?? 0) > time + 10) chords = [] // of an audio context that is gone
    orbits.set(v.orbit, chords)
    let chord = chords.find((c) => Math.abs(c.time - time) < 0.001)
    if (!chord) {
      chords.push((chord = { time, notes: [] }))
      chords.sort((a, b) => a.time - b.time)
      if (chords.length > REMEMBERED) chords.shift()
    }
    // the notes of a chord slide from those of the last one, in order. When it had fewer, the rest share its last note.
    const last = chords[chords.indexOf(chord) - 1]
    const from = last?.notes[Math.min(chord.notes.length, last.notes.length - 1)]
    // no longer than the note, which would end before it is in tune
    const seconds = Math.min(Number(v.glide) || 0, length)
    const note = { hz, cents: 0, speed: seconds / 5 } // within a few cents by the end
    if (from && seconds > 0 && hz > 0) {
      const left = from.cents ? from.cents * Math.exp(-(time - last.time) / from.speed) : 0
      note.cents = 1200 * Math.log2(from.hz / hz) + left
      param.setValueAtTime(note.cents, time)
      param.setTargetAtTime(0, time, note.speed)
    }
    chord.notes.push(note)
  }
}
export type Glide = ReturnType<typeof createGlide>
