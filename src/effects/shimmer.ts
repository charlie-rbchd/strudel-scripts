import { defineWorklet } from '../shared/worklet'
import { createLimiter, createReverb } from './grain-parts'

// A reverb of which the tail goes around again at another pitch, so that it climbs.
//
// It runs in an audio worklet (see worklet.ts), so it can't use anything from outside the function.
const SETTINGS = {
  shimmer: [0, 0, 1], // default, from, to
  shimmersize: [0.7, 0, 1],
  shimmerfeedback: [0.5, 0, 1],
  shimmerpitch: [12, -24, 24], // semitones
} as const
export type ShimmerControl = keyof typeof SETTINGS
export const SHIMMER_CONTROLS = Object.keys(SETTINGS) as ShimmerControl[]
export const shimmerDefault = (control: ShimmerControl) => SETTINGS[control][0]

interface Parts {
  createReverb: typeof createReverb
  createLimiter: typeof createLimiter
}
export function createShimmer(rate: number, parts: Parts) {
  const SMOOTH = 1 - Math.exp(-1 / (0.02 * rate))
  const PIECE = Math.round(0.16 * rate) // samples
  const SPREAD = 0.04 * rate // samples: pieces start at slightly different times, or you would hear them come and go
  const SIZE = 2 ** Math.ceil(Math.log2(4 * PIECE + SPREAD + 4)) // for 24 semitones up
  const pole = (hz: number) => 1 - Math.exp((-2 * Math.PI * hz) / rate)
  const LOWS = pole(40) // they would pile up when it goes down
  const QUIET = 1e-5
  const REST = 0.5 * rate // samples: longer than anything takes to come out of the reverb

  const reverb = parts.createReverb(rate)
  const limit = parts.createLimiter(1 / (4 * rate), 0.9)
  const tape = new Float32Array(SIZE)
  let head = 0
  // the pitch is changed by two pieces at a time, each of which fades in while the other fades out
  const pieces = [0, PIECE >> 1].map((at) => ({ at, delay: 1, speed: 1 }))
  let [amount, size, feedback] = [0, 0, 0]
  let last: Record<ShimmerControl, number> | undefined
  let [low, dull, duller] = [0, 0, 0]
  let quiet = REST
  const wet = [0, 0]

  return function play(input: Float32Array[], output: Float32Array[], p: Record<ShimmerControl, number>) {
    if (!last) [amount, size, feedback] = [p.shimmer, p.shimmersize, p.shimmerfeedback]
    // what rings out keeps its settings, such as after a fill
    if (!last || p.shimmer > 0) last = { ...p }
    const { shimmersize, shimmerfeedback, shimmerpitch } = last
    const speed = 2 ** (shimmerpitch / 12)
    const highs = pole(Math.min(9000, (0.4 * rate) / speed)) // each time around is a bit softer, and none can fold back

    for (let i = 0; i < output[0].length; i++) {
      amount += (p.shimmer - amount) * SMOOTH
      if (p.shimmer === 0 && amount < 1e-5) amount = 0 // then the sound passes as it is
      size += (shimmersize - size) * SMOOTH
      feedback += (shimmerfeedback - feedback) * SMOOTH
      const left = input[0]?.[i] ?? 0
      const right = (input[1] ?? input[0])?.[i] ?? 0
      // what goes in follows the amount, rather than what comes out, so that it rings out when you turn it off
      const send = amount * (2 - amount)
      const isHeard = Math.max(Math.abs(left), Math.abs(right)) * send > QUIET
      quiet = isHeard || Math.max(Math.abs(wet[0]), Math.abs(wet[1])) > QUIET ? 0 : quiet + 1
      if (quiet > REST) wet[0] = wet[1] = 0
      else {
        let shifted = 0
        for (const piece of pieces) {
          if (piece.at === 0) {
            piece.speed = speed
            piece.delay = 2 + Math.max(0, speed - 1) * PIECE + Math.random() * SPREAD
          }
          const place = head - 1 - piece.delay + SIZE
          const whole = Math.floor(place)
          const [a, b] = [tape[whole & (SIZE - 1)], tape[(whole + 1) & (SIZE - 1)]]
          shifted += (a + (b - a) * (place - whole)) * Math.sin((Math.PI * piece.at) / PIECE)
          piece.delay += 1 - piece.speed
          piece.at = (piece.at + 1) % PIECE
        }

        // The larger the reverb, the more adds up in it. Measured with noise of up to 1 kHz, this makes up for that: what goes around
        // is always less than what came in, and the reverb about as loud as the sound.
        const tail = 0.3 + 0.62 * size
        const even = Math.sqrt(1 - tail * tail)
        const around = 0.9 * feedback
        const again = shifted * around * (even / 0.62)
        wet[0] = left * send + again / 2
        wet[1] = right * send + again / 2
        reverb(wet, 1, tail)

        const sum = (wet[0] + wet[1]) * limit(wet[0], wet[1]) ** 2 // a tone that the reverb favors could get too loud
        low += (sum - low) * LOWS
        dull += (sum - low - dull) * highs
        duller += (dull - duller) * highs
        tape[head] = duller
        head = (head + 1) & (SIZE - 1)
        const level = 1.2 * even * Math.sqrt(1 - around * around)
        wet[0] *= level
        wet[1] *= level
      }
      const dry = (1 - amount) * (1 + amount)
      output[0][i] = left * dry + wet[0]
      if (output[1]) output[1][i] = right * dry + wet[1]
    }
  }
}

export const shimmer = defineWorklet(
  'shimmer',
  SHIMMER_CONTROLS.map((name) => {
    const [defaultValue, minValue, maxValue] = SETTINGS[name]
    return { name, defaultValue, minValue, maxValue }
  }),
  { createReverb, createLimiter, createShimmer },
  `createShimmer(sampleRate, { createReverb, createLimiter })`,
)
