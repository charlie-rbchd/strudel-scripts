import { defineWorklet } from '../shared/worklet'
import { createLine } from './line'

// From a chorus to a vibrato: a copy of the sound whose pitch goes up and down, next to the sound or instead of it. It
// moves a short delay on each side, as the chorus of a Juno-106 does, and unless set otherwise it is the button I of that
// one. See https://github.com/kayrockscreenprinting/ultramaster_kr106 and https://github.com/pendragon-andyh/Juno60
//
// It runs in an audio worklet (see worklet.ts), so it can't use anything from outside the function.
const SETTINGS = {
  sway: [0, 0, 1], // default, from, to
  swayrate: [0.5, 0.05, 10], // Hz
  swaydepth: [8, 0, 100], // cents
  swaywidth: [1, 0, 1],
} as const
export type SwayControl = keyof typeof SETTINGS
export type SwayParams = Record<SwayControl, number>
export const SWAY_CONTROLS = Object.keys(SETTINGS) as SwayControl[]
export const swayDefault = (control: SwayControl) => SETTINGS[control][0]

export function createSway(rate: number, line: typeof createLine) {
  const SHORTEST = 0.0012 * rate // samples, of the delay
  const LONGEST = 0.008 * rate // that it moves each way. A slower one would need more to bend as far.
  const STEP = 8 // samples between two looks at where it is
  const FADE = 1 - Math.exp(-1 / (0.01 * rate))
  const settle = 1 - Math.exp(-STEP / (0.3 * rate)) // slow, as the pitch bends while a setting changes

  // The delay chips of the Juno are between two filters, which take away what is above 10 kHz or so
  const w = (2 * Math.PI * 12000) / rate
  const alpha = Math.sin(w) / Math.SQRT2
  const [b0, a1, a2] = [(1 - Math.cos(w)) / 2, -2 * Math.cos(w), 1 - alpha].map((x) => x / (1 + alpha))
  const createFilter = () => {
    let [s1, s2] = [0, 0]
    return (x: number) => {
      const y = b0 * x + s1
      s1 = 2 * b0 * x - a1 * y + s2
      s2 = b0 * x - a2 * y
      return y
    }
  }
  const sides = [0, 1].map(() => ({
    line: line(Math.ceil(SHORTEST + 2 * LONGEST) + 4),
    filters: [createFilter(), createFilter()],
    delay: 0,
    slope: 0,
  }))
  let now: SwayParams | undefined // while it is heard
  let [amount, turns] = [0, 0]

  // Between -1 and 1. A triangle keeps the copy as far out of tune all the time, which is what a chorus needs. A fast one
  // would jump between two pitches, as a trill does, so it gets rounder from 1 Hz, up to a sine at 4 Hz.
  const shape = (turn: number, hz: number) => {
    const at = turn - Math.floor(turn)
    const round = Math.min(1, Math.max(0, Math.log2(hz) / 2))
    const triangle = 1 - 4 * Math.abs(at - 0.5)
    return triangle + (-(2 / Math.PI) * Math.cos(2 * Math.PI * at) - triangle) * round // bends the pitch as far
  }
  const look = ({ swayrate, swaydepth, swaywidth }: SwayParams, side: number) => {
    const reach = Math.min(LONGEST, ((2 ** (swaydepth / 1200) - 1) / (4 * swayrate)) * rate)
    return SHORTEST + reach * (1 + shape(turns + (side * swaywidth) / 2, swayrate))
  }

  return function play(input: Float32Array[], output: Float32Array[], wanted: SwayParams, frame: number) {
    if (!now && wanted.sway > 0) {
      now = { ...wanted }
      // by the clock, so that all the tracks that have the same settings move together
      turns = (frame / rate) * now.swayrate
      sides.forEach((side, c) => (side.delay = look(now!, c)))
    }
    for (let i = 0; i < output[0].length; i++) {
      if (now && i % STEP === 0) {
        now.swayrate *= (wanted.swayrate / now.swayrate) ** settle
        now.swaydepth += (wanted.swaydepth - now.swaydepth) * settle
        now.swaywidth += (wanted.swaywidth - now.swaywidth) * settle
        turns += (now.swayrate * STEP) / rate
        for (let c = 0; c < 2; c++) sides[c].slope = (look(now, c) - sides[c].delay) / STEP
      }
      amount += (wanted.sway - amount) * FADE
      if (wanted.sway === 0 && amount < 1e-5) {
        amount = 0 // then the sound passes as it is
        now = undefined
      }
      // as loud all the way, as the two aren't in step
      const dry = Math.cos((amount * Math.PI) / 2)
      const wet = Math.sin((amount * Math.PI) / 2)
      for (let c = 0; c < 2; c++) {
        const side = sides[c]
        const x = (input[c] ?? input[0])?.[i] ?? 0
        side.line.write(x)
        side.delay += side.slope
        const copy = now ? side.filters[1](side.filters[0](side.line.read(side.delay))) : 0
        if (output[c]) output[c][i] = now ? x * dry + copy * wet : x
      }
    }
  }
}

export const sway = defineWorklet(
  'sway',
  SWAY_CONTROLS.map((name) => {
    const [defaultValue, minValue, maxValue] = SETTINGS[name]
    return { name, defaultValue, minValue, maxValue }
  }),
  { createLine, createSway },
  `createSway(sampleRate, createLine)`,
)
