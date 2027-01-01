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

export function toCode(phrase: Phrase) {
  const { notes, steps, grid } = tidy(phrase)
  const voices = voicesOf(notes)
  const by = notes.flatMap(({ step, length }) => [step, length]).reduce(divisor, divisor(steps, grid))
  const line = (voice: GridNote[][], show: (chord: GridNote[]) => string) => {
    const words: string[] = []
    const add = (word: string, length: number) => {
      if (length > 0) words.push(length === by ? word : `${word}@${length / by}`)
    }
    let at = 0
    voice.forEach((chord) => {
      const { step, length } = chord[0]
      add('~', step - at)
      add(show(chord), length)
      at = step + length
    })
    add('~', steps - at)
    const all = words.join(' ')
    return steps === grid ? all : `<${all}>*${grid / by}`
  }
  const names = (chord: GridNote[]) =>
    chord.length > 1 ? `[${chord.map(({ note }) => note).join(',')}]` : chord[0].note
  const loudness = (chord: GridNote[]) =>
    String(+Math.max(...chord.map(({ velocity }) => velocity)).toFixed(2)).replace(/^0\./, '.')
  if (notes.every(({ velocity }) => velocity === 1)) return `note("${voices.map((v) => line(v, names)).join(', ')}")`
  const parts = voices.map((v) => `note("${line(v, names)}").velocity("${line(v, loudness)}")`)
  return parts.length > 1 ? `stack(${parts.join(', ')})` : parts[0]
}
