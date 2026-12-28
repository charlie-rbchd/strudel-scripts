import { defineWorklet } from '../shared/worklet'

// Repeats what it hears first, over and over. It starts at a given time, or when its length is no longer 0.
// It runs in an audio worklet (see worklet.ts), so it can't use anything from outside the function.
export function createStutter(rate: number, start: number) {
  const LONGEST = Math.ceil(4 * rate)
  const EARLY = Math.round(0.005 * rate) // starts a little before the beat, so that the attack of a drum is all there
  const FADE = Math.round(0.003 * rate) // from one place to another
  const SIZE = LONGEST + 2 * (EARLY + FADE)
  const tape = [new Float32Array(SIZE), new Float32Array(SIZE)]
  let now = 0 // samples since it was made
  let begin = -1 // of what repeats, on the tape
  let at = -1 // what is heard
  let before = 0 // what was heard, while it fades
  let fading = 0

  // `seconds` is how long the part is that repeats. At 0, everything passes.
  return function play(input: Float32Array[], output: Float32Array[], seconds: number, frame: number) {
    const length = Math.min(LONGEST, Math.max(FADE, seconds * rate))
    for (let i = 0; i < output[0].length; i++, now++) {
      const on = seconds > 0 && frame + i >= start
      if (!on) begin = -1
      else if (begin < 0) begin = Math.max(0, now - EARLY)
      const since = now - begin
      const isWriting = !on || since < SIZE // then it keeps what it has
      const to = on && since >= length ? begin + Math.floor(since % length) : now
      if (to !== at + 1) {
        before = at + 1
        fading = at < 0 ? 0 : FADE
      }
      at = to
      for (let c = 0; c < output.length; c++) {
        const x = (input[c] ?? input[0])?.[i] ?? 0
        if (isWriting) tape[c][now % SIZE] = x
        const y = at === now ? x : tape[c][at % SIZE]
        const old = before === now ? x : tape[c][before % SIZE]
        output[c][i] = y + ((old - y) * fading) / FADE
      }
      if (fading > 0) {
        fading--
        before++
      }
    }
  }
}

export const stutter = defineWorklet(
  'stutter',
  [
    { name: 'seconds', defaultValue: 0, minValue: 0, maxValue: 60 },
    { name: 'open', defaultValue: 1, minValue: 0, maxValue: 1 }, // 0 while the track is muted, which would go on
  ],
  { createStutter },
  `(play => (input, output, { seconds, open }, frame) => play(input, output, open > 0.5 ? seconds : 0, frame))(
    createStutter(sampleRate, (options.start || 0) * sampleRate))`,
)
