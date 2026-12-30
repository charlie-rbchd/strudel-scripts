import type { FeatureContext } from '../feature'
import { pointOf } from './mutate'

// open(count): how many notes of its scale a melody has. The most important ones come first: the root, the fifth, the
// third, the seventh, and then the rest. Each note goes to the nearest one that is there.

const LETTERS = 'CDEFGAB'
const ORDER = [1, 5, 3, 7, 2, 4, 6]
const PERFECT: Record<number, number> = { 4: 5, 5: 7 } // semitones above the root

const parse = (name: string) => {
  const [, pitch, octave] = /^(.+?)(-?\d+)$/.exec(name)!
  return { pitch, octave: +octave, midi: noteToMidi!(name) }
}
type Note = ReturnType<typeof parse>

// the notes of one octave of a scale, from its root up, in the order in which they come in
export function byImportance(names: string[]): Note[] {
  const notes = names.map(parse)
  const degreeOf = ({ pitch }: Note) => ((LETTERS.indexOf(pitch[0]) - LETTERS.indexOf(notes[0].pitch[0]) + 7) % 7) + 1
  const ranks = new Map<Note, number>()
  for (const degree of ORDER) {
    const same = notes.filter((note) => degreeOf(note) === degree)
    // of two fifths, as in a blues scale, the perfect one
    const main = same.find((note) => note.midi - notes[0].midi === PERFECT[degree]) ?? same[0]
    // the other one is a color, and comes after all that have a degree of their own
    for (const note of same) ranks.set(note, ORDER.indexOf(degree) + (note === main ? 0 : ORDER.length))
  }
  return notes.sort((a, b) => ranks.get(a)! - ranks.get(b)!)
}

// the name of the nearest of these notes, in any octave, and the higher one of two that are as near
export function nearest(midi: number, notes: Note[]) {
  let best = { name: '', distance: Infinity, midi: 0 }
  for (const note of notes) {
    const below = Math.floor((midi - note.midi) / 12)
    for (const by of [below, below + 1]) {
      const at = note.midi + 12 * by
      const distance = Math.abs(at - midi)
      if (distance < best.distance || (distance === best.distance && at > best.midi))
        best = { name: note.pitch + (note.octave + by), distance, midi: at }
    }
  }
  return best.name
}

const MOST = 24 // notes in an octave of a scale
const nameOf = (value: unknown) => ((value as { note?: unknown })?.note ?? value) as string | number

export function installOpen(rt: FeatureContext) {
  // Strudel knows the scales, so ask it for the steps of the first octave
  const scales = new Map<string, Note[]>()
  const notesOf = (scale: string) => {
    if (!scales.has(scale)) {
      const step = (i: number) => reify(i).scale!(scale.replaceAll(' ', ':')).queryArc(0, 1)[0]?.value as string
      const names = [step(0)]
      const isInOctave = (name: string) => noteToMidi!(name) < noteToMidi!(names[0]) + 12
      for (let i = 1; i < MOST && isInOctave(step(i)); i++) names.push(step(i))
      scales.set(scale, byImportance(names))
    }
    return scales.get(scale)!
  }

  Pattern.prototype.open = function (count: unknown) {
    const counts = reify(count)
    return new Pattern((state) =>
      this.query(state).map((hap) => {
        const scale = hap.context?.scale
        if (typeof scale !== 'string') throw new Error('open needs a scale before it, as in .scale("C:minor").open(3)')
        const onset = (hap.whole ?? hap.part).begin
        const value = counts.queryArc(onset, onset, state.controls)[0]?.value
        const amount = Math.max(1, Number(value))
        const notes = notesOf(scale)
        const name = nameOf(hap.value)
        const midi = typeof name === 'number' ? name : noteToMidi!(name)
        if (!(amount < notes.length) || !Number.isFinite(midi)) return hap
        // between two whole numbers, some steps of the cycle have the next note already, and always the same ones
        const whole = Math.floor(amount)
        const step = onset.valueOf() - Math.floor(onset.valueOf())
        const size = whole + (amount - whole > pointOf(step, whole) ? 1 : 0)
        const note = nearest(midi, notes.slice(0, size))
        return hap.withValue((v) => (typeof v === 'object' ? { ...v, note } : note))
      }),
    )
  }
  rt.onCleanup(() => Reflect.deleteProperty(Pattern.prototype, 'open'))
}
