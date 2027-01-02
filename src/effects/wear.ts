import { defineWorklet } from '../shared/worklet'

// What age does to a tape, other than to its speed (see tape.ts): a dull and uneven sound, moments where it is almost
// gone, and hiss.
//
// It runs in an audio worklet (see worklet.ts), so it can't use anything from outside the function.
export const WEAR_CONTROLS = {
  wear: [0, 0, 1], // default, from, to
  dropout: [0, 0, 1],
  hiss: [0, 0, 1],
} as const
export type WearParams = Record<keyof typeof WEAR_CONTROLS, number>

export function createWear(rate: number) {
  const SMOOTH = 1 - Math.exp(-1 / (0.02 * rate))
  const [BRIGHT, DULL] = [18000, 2500] // Hz, what is left of the highs without and with wear
  const LOUD = 0.25 // stays as loud as it was. What is louder gets softer, and the other way around.
  const [HISS, HOLD, FADE] = [0.03, rate, rate] // the most, and how long it goes on after the sound
  const HEARD = 1e-4

  const amounts = { wear: 0, hiss: 0 }
  let isNew = true
  const pole = (hz: number) => 1 - Math.exp((-2 * Math.PI * Math.min(hz, rate / 2)) / rate)

  // from 0 to 1, slowly and at random
  const createWander = (seconds: number) => {
    let [from, to, at] = [Math.random(), Math.random(), Math.random()]
    return (samples: number) => {
      at += samples / (seconds * rate)
      if (at >= 1) [from, to, at] = [to, Math.random(), at % 1]
      return from + (to - from) * at * at * (3 - 2 * at)
    }
  }
  const [tone, volume] = [createWander(0.7), createWander(0.4)]

  let wait = Infinity // samples until the sound drops out
  let [since, length, depth] = [0, 0, 0] // of a dropout. The length is 0 when there is none.
  const next = (dropout: number) => -Math.log(1 - Math.random()) * 4 * 0.05 ** dropout * rate
  let silent = Infinity // samples since there was a sound
  let gate = 0

  const channels = [0, 1].map(() => ({ low: 0, dull: 0, duller: 0, gone: 0, noise: 0 }))

  return function play(input: Float32Array[], output: Float32Array[], wanted: WearParams) {
    const size = output[0].length
    if (isNew) Object.assign(amounts, { wear: wanted.wear, hiss: wanted.hiss })
    isNew = false
    const { dropout } = wanted
    if (dropout === 0) wait = Infinity
    else if (wait === Infinity) wait = next(dropout)
    else if (wait > 4 * 4 * 0.05 ** dropout * rate) wait = next(dropout) // the knob went up

    const highs = pole(BRIGHT * (DULL / BRIGHT) ** amounts.wear * 2 ** (-1.5 * amounts.wear * tone(size)))
    const lows = pole(20 + 100 * amounts.wear)
    const uneven = 1 - 0.3 * volume(size)
    const drive = 8 * Math.max(amounts.wear, 0.001)
    const level = LOUD / Math.tanh(drive * LOUD)

    for (let i = 0; i < size; i++) {
      for (const name of ['wear', 'hiss'] as const) {
        amounts[name] += (wanted[name] - amounts[name]) * SMOOTH
        if (wanted[name] === 0 && amounts[name] < 1e-5) amounts[name] = 0 // then the sound passes as it is
      }
      const isWorn = Math.min(1, amounts.wear * 20)
      const loudness = 1 + (uneven - 1) * amounts.wear

      if (length === 0 && --wait <= 0) {
        length = Math.round((0.5 + Math.random()) * 0.5 * 0.12 ** dropout * rate)
        depth = 0.6 + 0.4 * Math.random()
        since = 0
      }
      let gone = 0 // from 0 to 1 and back
      if (length > 0) {
        gone = depth * (0.5 - 0.5 * Math.cos((2 * Math.PI * ++since) / length))
        if (since >= length) {
          length = 0
          wait = dropout > 0 ? next(dropout) : Infinity
        }
      }
      const near = gone > 0 ? pole(BRIGHT * (800 / BRIGHT) ** gone) : 1

      const left = input[0]?.[i] ?? 0
      silent = Math.abs(left) > HEARD || Math.abs(input[1]?.[i] ?? 0) > HEARD ? 0 : silent + 1
      gate = Math.min(1, Math.max(0, gate + (silent < HOLD ? 1 / (0.02 * rate) : -1 / FADE)))

      for (let c = 0; c < output.length; c++) {
        const s = channels[c]
        const x = (input[c] ?? input[0])?.[i] ?? 0
        let y = x
        if (isWorn > 0) {
          s.low += (x - s.low) * lows
          s.dull += (Math.tanh((x - s.low) * drive) * level - s.dull) * highs
          s.duller += (s.dull - s.duller) * highs
          y += (s.duller * loudness - y) * isWorn
        }
        if (amounts.hiss > 0 && gate > 0) {
          const white = 2 * Math.random() - 1
          s.noise += (white - s.noise) * 0.1
          y += (white - s.noise) * HISS * amounts.hiss * amounts.hiss * gate
        }
        s.gone += (y - s.gone) * near
        output[c][i] = gone > 0 ? s.gone * (1 - 0.95 * gone) : y
      }
    }
  }
}

export const wear = defineWorklet('wear', WEAR_CONTROLS, { createWear }, `createWear(sampleRate)`)
