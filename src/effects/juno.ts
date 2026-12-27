import { defineWorklet } from '../shared/worklet'
import { createLine } from './line'

// The chorus of a Juno-106: one triangle LFO moves two short delays, left and right in opposite directions.
// The rate of I was measured on a 106. The rest comes from a Juno-6, which has the same delay chips. See
// https://github.com/kayrockscreenprinting/ultramaster_kr106 and https://github.com/pendragon-andyh/Juno60
//
// It runs in an audio worklet (see worklet.ts), so it can't use anything from outside the function.
export function createJuno(rate: number, line: typeof createLine) {
  const MODES = [
    { hz: 0, depth: 0 },
    { hz: 0.514, depth: 0.00213 }, // I
    { hz: 0.842, depth: 0.00171 }, // II
  ]
  const CENTER = 0.0033 // seconds
  // The delayed sound is louder than the dry one. Together they are about as loud as what comes in.
  const [DRY, WET] = [0.863, 1.257].map((gain) => gain / Math.hypot(0.863, 1.257))
  const FADE = 1 / (0.01 * rate) // each sample, when the mode changes

  // The delay chips are between two filters, which take away what is above 10 kHz or so
  const w = (2 * Math.PI * 12000) / rate
  const alpha = Math.sin(w) / Math.SQRT2
  const [b0, a1, a2] = [(1 - Math.cos(w)) / 2, -2 * Math.cos(w), 1 - alpha].map((x) => x / (1 + alpha))
  const filter = () => {
    let [s1, s2] = [0, 0]
    return (x: number) => {
      const y = b0 * x + s1
      s1 = 2 * b0 * x - a1 * y + s2
      s2 = b0 * x - a2 * y
      return y
    }
  }
  const before = filter()
  const after = [filter(), filter()]
  const delay = line(Math.ceil(0.006 * rate) + 8)
  let mode = -1
  let wet = 0 // from 0 to 1

  // `wanted` is 1 or 2, and 0 for off
  return function play(input: Float32Array[], output: Float32Array[], wanted: number, frame: number) {
    const next = Math.min(2, Math.max(0, Math.round(wanted)))
    if (mode < 0) {
      mode = next
      wet = 1
    }
    for (let i = 0; i < output[0].length; i++) {
      if (mode === next) wet = Math.min(1, wet + FADE)
      else if ((wet = Math.max(0, wet - FADE)) === 0) mode = next
      const { hz, depth } = MODES[mode]
      const amount = mode ? wet : 0
      // by the time of the audio, so that all the notes of a chord move together
      const phase = (((frame + i) / rate) * hz) % 1
      const lfo = 1 - 4 * Math.abs(phase - 0.5)
      const [left, right] = [input[0]?.[i] ?? 0, (input[1] ?? input[0])?.[i] ?? 0]
      delay.write(before((left + right) / 2)) // the hardware is mono until here
      for (let c = 0; c < 2; c++) {
        const delayed = after[c](delay.read((CENTER + (c ? -1 : 1) * depth * lfo) * rate))
        output[c][i] = (c ? right : left) * (1 + (DRY - 1) * amount) + delayed * WET * amount
      }
    }
  }
}

export const juno = defineWorklet(
  'juno',
  [{ name: 'mode', defaultValue: 0, minValue: 0, maxValue: 2 }],
  { createLine, createJuno },
  `(play => (input, output, { mode }, frame) => play(input, output, mode, frame))(createJuno(sampleRate, createLine))`,
)
