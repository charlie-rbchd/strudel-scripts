import { defineWorklet } from '../shared/worklet'
import { createLine } from './line'

// The pitch and level of a worn tape: wow drifts slowly, flutter trembles. Both move a short delay. An old tape mostly
// runs nearly right, and now and then it doesn't. So each of them has a few speeds at once, and comes and goes.
//
// It runs in an audio worklet (see worklet.ts), so it can't use anything from outside the function.
export function createTape(rate: number, line: typeof createLine) {
  // How far they go at 1, in seconds, with how many times a second they turn and how much of it that is
  const [WOW_DEPTH, FLUTTER_DEPTH] = [0.024, 0.0016]
  const DIP = 0.3 // of the level, with flutter at 1
  const LEAST = 2 // samples, for reading between them
  const STEP = 32 // samples between two looks at where the tape is
  const settle = 1 - Math.exp(-1 / (0.5 * rate)) // slow, as the pitch bends while an amount changes

  // How much of its depth an amount gives: `low` of it for each step at first, and more and more towards 1
  const curve = (amount: number, low: number) => amount * (low + (1 - low) * amount * amount)

  // From 0 to 1, always the same at the same time, so that all the tracks that have it move together
  const random = (n: number) => {
    const x = Math.sin(n * 12.9898) * 43758.5453
    return x - Math.floor(x)
  }
  // Between -1 and 1, mostly around 0. It passes near random points rather than through them, or it would stop at each.
  let shift = 0
  const createWander = (hz: number) => {
    const from = (shift += 1000)
    let [n, a, b, c, d] = [NaN, 0, 0, 0, 0]
    return (time: number) => {
      const whole = Math.floor(time * hz)
      if (whole !== n) {
        n = whole
        ;[a, b, c, d] = [0, 1, 2, 3].map((i) => 2 * random(n + i + from) - 1)
      }
      const t = time * hz - n
      const u = 1 - t
      return (
        (u * u * u * a + (4 - 6 * t * t + 3 * t * t * t) * b + (4 - 6 * u * u + 3 * u * u * u) * c + t * t * t * d) / 6
      )
    }
  }
  // From 0 to 1: several of them, each with its part, and all of them stronger or weaker as time goes by, down to `least`
  const createDrift = (swell: number, least: number, ...parts: [hz: number, part: number][]) => {
    const wanders = parts.map(([hz, part]) => ({ part, wander: createWander(hz) }))
    const strength = createWander(swell)
    return (time: number) => {
      const s = 0.5 + 0.5 * Math.tanh(3 * strength(time))
      let sum = 0
      for (const { part, wander } of wanders) sum += part * wander(time)
      return 0.5 + 0.5 * Math.tanh(sum * (least + (1 - least) * s))
    }
  }
  const wowing = createDrift(0.35, 0.25, [0.7, 2.2], [1.7, 1.1], [3.9, 0.45])
  const fluttering = createDrift(1.3, 0.15, [11, 1.3], [17, 0.8], [29, 0.5])
  const dipping = createDrift(1.1, 0.15, [7, 1.5], [15, 1])

  const look = (time: number) => [wowing(time), fluttering(time), dipping(time)]
  let [at, next, steps] = [look(0), look(0), look(0)]
  let seen = NaN // the frame that `next` is for

  const size = Math.ceil((WOW_DEPTH + FLUTTER_DEPTH) * rate) + 8
  const lines = [line(size), line(size)]
  let [wow, flutter, dip] = [-1, -1, -1] // after the curve, so that a big change doesn't bend the pitch even more

  return function play(
    input: Float32Array[],
    output: Float32Array[],
    wanted: { wow: number; flutter: number },
    frame: number,
  ) {
    const [toWow, toFlutter] = [curve(wanted.wow, 0.4), curve(wanted.flutter, 0.5)]
    if (wow < 0) [wow, flutter, dip] = [toWow, toFlutter, wanted.flutter]
    for (let i = 0; i < output[0].length; i++) {
      wow += (toWow - wow) * settle
      flutter += (toFlutter - flutter) * settle
      dip += (wanted.flutter - dip) * settle
      if (i % STEP === 0) {
        at = [...(seen === frame + i ? next : look((frame + i) / rate))]
        seen = frame + i + STEP
        next = look(seen / rate)
        steps = next.map((x, k) => (x - at[k]) / STEP)
      }
      const delay = wow * WOW_DEPTH * at[0] + flutter * FLUTTER_DEPTH * at[1] // seconds
      const level = 1 - dip * DIP * at[2]
      for (let k = 0; k < 3; k++) at[k] += steps[k]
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
