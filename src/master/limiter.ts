import { defineWorklet } from '../shared/worklet'

// Keeps the mix below a level. The browser's compressor reacts to a peak, so the start of it gets through. This one
// delays the sound a little, and turns it down before the peak is there.
//
// It runs in an audio worklet (see worklet.ts), so it can't use anything from outside the function.
export function createLimiter(rate: number) {
  const SIZE = Math.round(0.002 * rate) // samples it looks ahead
  const rising = 1 - Math.exp(-1 / rate / 0.1)
  const sound = [new Float32Array(SIZE), new Float32Array(SIZE)]
  const needed = new Float64Array(SIZE).fill(1) // the gain that each of these samples needs
  const held = new Float64Array(SIZE).fill(1) // the lowest of those, which goes back up slowly
  let at = 0
  let least = 1 // of `needed`
  let sum = SIZE // of `held`

  // `ceiling` is in dB
  return function limit(input: Float32Array[], output: Float32Array[], ceiling: number) {
    const top = 10 ** (ceiling / 20)
    for (let i = 0; i < output[0].length; i++) {
      let peak = 0
      for (const channel of input) peak = Math.max(peak, Math.abs(channel[i]))
      const gone = needed[at]
      needed[at] = peak > top ? top / peak : 1
      if (needed[at] <= least) least = needed[at]
      else if (gone === least && least < 1) {
        least = 1
        for (const gain of needed) if (gain < least) least = gain
      }
      const last = held[(at || SIZE) - 1]
      sum -= held[at]
      held[at] = Math.min(least, last + (1 - last) * rising)
      sum += held[at]

      // The mean of the last gains gets to the one a peak needs just when that peak comes out, without a jump
      const next = (at + 1) % SIZE
      for (let c = 0; c < output.length; c++) {
        sound[c][at] = (input[c] ?? input[0])?.[i] ?? 0
        output[c][i] = (sound[c][next] * sum) / SIZE
      }
      at = next
    }
  }
}

export const limiter = defineWorklet(
  'limiter',
  [{ name: 'ceiling', defaultValue: 0, minValue: -40, maxValue: 0 }],
  { createLimiter },
  `(limit => (input, output, { ceiling }) => limit(input, output, ceiling))(createLimiter(sampleRate))`,
)
