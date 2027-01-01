// Notes on a grid, and the code that plays them: "<c4@3 [e4,g4] ~@4>*16"

export interface GridNote {
  step: number // from the start of the phrase
  length: number // steps
  note: string
  velocity: number
}
export interface Phrase {
  notes: GridNote[]
  steps: number // how long it is
  grid: number // steps in a cycle
}

const NAMES = ['c', 'c#', 'd', 'eb', 'e', 'f', 'f#', 'g', 'ab', 'a', 'bb', 'b']
export const nameOf = (midi: number) => NAMES[midi % 12] + (Math.floor(midi / 12) - 1)

const LEGATO = 1 // step that a note may go on into the next one without being a voice of its own
// What was played isn't exact: notes that overlap a little follow each other, and the same note starts again
export function tidy({ notes, steps, grid }: Phrase): Phrase {
  const sorted = [...notes].sort((a, b) => a.step - b.step || b.length - a.length)
  const once = sorted.filter((x, i) => sorted.findIndex((y) => y.step === x.step && y.note === x.note) === i)
  const end = ({ step, length }: GridNote) => Math.min(steps, step + length)
  const cut = once.map((x) => {
    const later = once.filter((y) => y.step > x.step && y.step < end(x))
    const next = later.find((y) => y.note === x.note || end(x) - y.step <= LEGATO)
    return { ...x, length: (next?.step ?? end(x)) - x.step }
  })
  return { notes: cut, steps, grid }
}

const divisor = (a: number, b: number): number => (b ? divisor(b, a % b) : a)

// notes that start and end together are a chord, and chords that overlap are voices next to each other
function voicesOf(notes: GridNote[]) {
  const chords = new Map<string, GridNote[]>()
  notes.forEach((x) => {
    const key = `${x.step} ${x.length}`
    chords.set(key, [...(chords.get(key) ?? []), x])
  })
  const voices: GridNote[][][] = []
  for (const chord of chords.values()) {
    const { step } = chord[0]
    const free = voices.find((voice) => voice.at(-1)![0].step + voice.at(-1)![0].length <= step)
    if (free) free.push(chord)
    else voices.push([chord])
  }
  return voices
}

// a word for each part of a line, and how many steps it takes
type Word = [word: string, length: number]
function write(words: Word[], grid: number) {
  const steps = words.reduce((sum, [, length]) => sum + length, 0)
  const by = words.map(([, length]) => length).reduce(divisor, divisor(steps, grid))
  const all = words.map(([word, length]) => (length === by ? word : `${word}@${length / by}`)).join(' ')
  if (steps === grid) return all
  return grid === by ? `<${all}>` : `<${all}>*${grid / by}`
}
const namesIn = (chord: GridNote[]) =>
  chord.length > 1 ? `[${chord.map(({ note }) => note).join(',')}]` : chord[0].note
export const showVelocity = (velocity: number) => String(+velocity.toFixed(2)).replace(/^0\./, '.')
const velocityOf = (chord: GridNote[]) => showVelocity(Math.max(...chord.map(({ velocity }) => velocity)))

export function toCode(phrase: Phrase) {
  const { notes, steps, grid } = tidy(phrase)
  const voices = voicesOf(notes)
  const notesOf = (voice: GridNote[][]) => {
    let at = 0
    const words = voice.flatMap((chord): Word[] => {
      const { step, length } = chord[0]
      const rest = step - at
      at = step + length
      return [
        ['~', rest],
        [namesIn(chord), length],
      ]
    })
    return write(
      [...words, ['~', steps - at] as Word].filter(([, length]) => length > 0),
      grid,
    )
  }
  // only where it changes, as a note has the one from when it starts
  const velocitiesOf = (voice: GridNote[][]) => {
    const changes = voice.filter((chord, i) => !i || velocityOf(chord) !== velocityOf(voice[i - 1]))
    if (changes.length === 1) return velocityOf(changes[0])
    const starts = changes.map((chord, i) => (i ? chord[0].step : 0))
    return `"${write(
      changes.map((chord, i) => [velocityOf(chord), (starts[i + 1] ?? steps) - starts[i]]),
      grid,
    )}"`
  }
  const withVelocity = (code: string, velocity: string) => (velocity === '1' ? code : `${code}.velocity(${velocity})`)

  const velocities = voices.map(velocitiesOf)
  if (new Set(velocities).size === 1 || voices.length === 1)
    return withVelocity(`note("${voices.map(notesOf).join(', ')}")`, velocities[0])
  return `stack(${voices.map((voice, i) => withVelocity(`note("${notesOf(voice)}")`, velocities[i])).join(', ')})`
}
