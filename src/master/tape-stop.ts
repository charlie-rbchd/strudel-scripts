import { defineWorklet } from '../shared/worklet'

// Slows down until it stands still, as a tape machine or a turntable that is switched off. It starts at a given time,
// or when its length is no longer 0.
// It runs in an audio worklet (see worklet.ts), so it can't use anything from outside the function.
export function createTapeStop(rate: number, start: number) {
  const LONGEST = Math.ceil(16 * rate)
  const SIZE = LONGEST / 2 + 4 // it only gets half as far as the sound does
  const FADE = Math.round(0.005 * rate) // back to the sound
  const tape = [new Float32Array(SIZE), new Float32Array(SIZE)]
  let since = -1 // samples that went by since it began
  let at = 0 // where it is on the tape, which starts there too
  let mix = 0 // 1 is the tape, 0 the sound

  // `seconds` is how long it takes. At 0, everything passes.
  return function play(input: Float32Array[], output: Float32Array[], seconds: number, frame: number) {
    const length = Math.min(LONGEST, seconds * rate)
    for (let i = 0; i < output[0].length; i++) {
      const on = seconds > 0 && frame + i >= start
      if (on && since < 0) {
        since = at = 0
        mix = 1
      } else mix = Math.min(1, Math.max(0, mix + (on ? 1 : -1) / FADE))
      if (mix === 0) since = -1
      const speed = since < 0 ? 0 : Math.max(0, 1 - since / length || 0)
      // the slower, the quieter, until there is nothing left of the last sample
      const level = Math.min(1, speed * 4) * mix
      const from = Math.floor(at)
      const part = at - from
      for (let c = 0; c < output.length; c++) {
        const x = (input[c] ?? input[0])?.[i] ?? 0
        if (since >= 0 && since < SIZE) tape[c][since] = x
        const y = tape[c][from] + (part ? (tape[c][from + 1] - tape[c][from]) * part : 0)
        output[c][i] = y * level + x * (1 - mix)
      }
      if (since >= 0) {
        at = Math.min(SIZE - 2, at + speed)
        since++
      }
    }
  }
}

export const tapeStop = defineWorklet(
  'tape-stop',
  [{ name: 'seconds', defaultValue: 0, minValue: 0, maxValue: 60 }],
  { createTapeStop },
  `(play => (input, output, { seconds }, frame) => play(input, output, seconds, frame))(
    createTapeStop(sampleRate, (options.start || 0) * sampleRate))`,
)
