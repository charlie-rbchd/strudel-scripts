import { defineWorklet } from '../shared/worklet'
import { createLine } from './line'

// The pitch and level of a worn tape: wow drifts slowly, flutter trembles. Both move a short delay, without a pattern
// that you can hear.
//
// It runs in an audio worklet (see worklet.ts), so it can't use anything from outside the function.
export function createTape(rate: number, line: typeof createLine) {
  // How many times a second they turn, and how far they go at 1, in seconds. Notes end up to 10 ms after their sound
  // does, and a longer delay would be cut off there.
  const [WOW, WOW_DEPTH] = [2, 0.005]
  const [FLUTTER, FLUTTER_DEPTH] = [18, 0.0005]
  const DIP = 0.25 // of the level, with flutter at 1
  const LEAST = 2 // samples, for reading between them
  const settle = 1 - Math.exp(-1 / (0.5 * rate)) // slow, as the pitch bends while an amount changes

  // From 0 to 1, always the same at the same time, so that all the notes of a chord move together
  const random = (n: number) => {
    const x = Math.sin(n * 12.9898) * 43758.5453
    return x - Math.floor(x)
  }
  const wander = (at: number, shift: number) => {
    const n = Math.floor(at)
    const part = at - n
    const from = random(n + shift)
    return from + (random(n + 1 + shift) - from) * part * part * (3 - 2 * part)
  }
  const size = Math.ceil((WOW_DEPTH + FLUTTER_DEPTH) * rate) + 8
  const lines = [line(size), line(size)]
  let [wow, flutter] = [-1, -1]

  return function play(
    input: Float32Array[],
    output: Float32Array[],
    wanted: { wow: number; flutter: number },
    frame: number,
  ) {
    if (wow < 0) [wow, flutter] = [wanted.wow, wanted.flutter]
    for (let i = 0; i < output[0].length; i++) {
      wow += (wanted.wow - wow) * settle
      flutter += (wanted.flutter - flutter) * settle
      const time = (frame + i) / rate
      const delay = wow * WOW_DEPTH * wander(time * WOW, 0) + flutter * FLUTTER_DEPTH * wander(time * FLUTTER, 1000) // seconds
      const level = 1 - flutter * DIP * wander(time * FLUTTER, 2000)
      for (let c = 0; c < 2; c++) {
        lines[c].write((input[c] ?? input[0])?.[i] ?? 0)
        if (output[c]) output[c][i] = lines[c].read(LEAST + delay * rate) * level
      }
    }
  }
}

export const tape = defineWorklet(
  'tape',
  ['wow', 'flutter'].map((name) => ({ name, defaultValue: 0, minValue: 0, maxValue: 1 })),
  { createLine, createTape },
  `createTape(sampleRate, createLine)`,
)
