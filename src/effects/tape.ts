import { defineWorklet } from '../shared/worklet'
import { createLine } from './line'

// The pitch of a tape that doesn't run evenly: wow is slow, and flutter fast. Both move a short delay. What turns in a
// tape machine isn't quite round, so each has a cycle that comes back, never exactly the same, with some drift on top.
//
// It runs in an audio worklet (see worklet.ts), so it can't use anything from outside the function.
const SETTINGS = {
  wow: [0, 0, 1], // default, from, to
  wowrate: [1, 0.1, 10], // Hz
  flutter: [0, 0, 1],
  flutterrate: [12, 10, 100],
} as const
export type TapeControl = keyof typeof SETTINGS
export const TAPE_CONTROLS = Object.keys(SETTINGS) as TapeControl[]
export const tapeDefault = (control: TapeControl) => SETTINGS[control][0]

export function createTape(rate: number, line: typeof createLine) {
  const [WOW, FLUTTER] = [70, 35] // cents, how far the cycle of each bends the pitch at 1
  const LONGEST = 0.015 // seconds that the cycle moves the delay each way. A slower one would need more to bend as far.
  const MIDDLE = 2 // of the delay, next to that. The shapes below stay within it.
  const LEAST = 2 // samples, for reading between them
  const STEP = 8 // samples between two looks at where the tape is
  const settle = 1 - Math.exp(-STEP / (0.5 * rate)) // slow, as the pitch bends while a setting changes

  const random = (n: number) => {
    const x = Math.sin(n * 12.9898) * 43758.5453
    return x - Math.floor(x)
  }
  // Between -1 and 1, mostly around 0, and always the same at the same place. It passes near random points rather than
  // through them, or it would stop at each.
  let shift = 0
  const createWander = () => {
    const from = (shift += 1000)
    let [n, a, b, c, d] = [NaN, 0, 0, 0, 0]
    return (at: number) => {
      const whole = Math.floor(at)
      if (whole !== n) {
        n = whole
        ;[a, b, c, d] = [0, 1, 2, 3].map((i) => 2 * random(n + i + from) - 1)
      }
      const t = at - n
      const u = 1 - t
      return (
        (u * u * u * a + (4 - 6 * t * t + 3 * t * t * t) * b + (4 - 6 * u * u + 3 * u * u * u) * c + t * t * t * d) / 6
      )
    }
  }
  // Where the tape is after a number of turns: how far apart these are, how strong each is, and what drifts by itself
  const [speed, depth, drift] = [createWander(), createWander(), createWander()]
  const wowing = (turns: number) => {
    const angle = 2 * Math.PI * (turns + 0.6 * speed(turns * 0.5))
    return Math.sin(angle) * (0.7 + 0.5 * depth(turns * 0.4)) + 0.1 * Math.sin(2 * angle + 1) + 0.7 * drift(turns * 0.9)
  }
  // more like the edge of a capstan, which has bumps of its own
  const [hurry, strength, shiver] = [createWander(), createWander(), createWander()]
  const fluttering = (turns: number) => {
    const angle = 2 * Math.PI * (turns + 0.4 * hurry(turns * 0.35))
    const shape = Math.sin(angle) + 0.25 * Math.sin(2 * angle + 2) + 0.12 * Math.sin(3 * angle + 4)
    return shape * (0.8 + 0.4 * strength(turns * 0.11)) + 0.35 * shiver(turns * 1.3)
  }

  // how far the delay has to move for that many cents, at a number of turns a second
  const reach = (cents: number, hz: number) =>
    Math.min(LONGEST, ((Math.LN2 / 1200) * cents) / (2 * Math.PI * hz)) * rate
  // less in the lower half, where small steps count
  const curve = (amount: number) => amount * (0.4 + 0.6 * amount * amount)
  const lines = [line(Math.ceil(4 * MIDDLE * LONGEST * rate)), line(Math.ceil(4 * MIDDLE * LONGEST * rate))]
  let now: Record<TapeControl, number> | undefined
  const turns = { wow: 0, flutter: 0 }
  // The depth goes by the rate as it moves, or a faster one would bend the pitch far more on its way.
  const look = ({ wow, wowrate, flutter, flutterrate }: Record<TapeControl, number>) =>
    LEAST +
    (wow > 0 ? wow * reach(WOW, wowrate) * (MIDDLE + wowing(turns.wow)) : 0) +
    (flutter > 0 ? flutter * reach(FLUTTER, flutterrate) * (MIDDLE + fluttering(turns.flutter)) : 0)
  let [delay, slope] = [0, 0]

  return function play(
    input: Float32Array[],
    output: Float32Array[],
    wanted: Record<TapeControl, number>,
    frame: number,
  ) {
    const to = { ...wanted, wow: curve(wanted.wow), flutter: curve(wanted.flutter) }
    if (!now) {
      now = { ...to }
      // by the clock, so that all the tracks that have the same settings move together
      turns.wow = (frame / rate) * now.wowrate
      turns.flutter = (frame / rate) * now.flutterrate
      delay = look(now)
    }
    for (let i = 0; i < output[0].length; i++) {
      if (i % STEP === 0) {
        now.wowrate *= (to.wowrate / now.wowrate) ** settle
        now.flutterrate *= (to.flutterrate / now.flutterrate) ** settle
        for (const name of ['wow', 'flutter'] as const) {
          now[name] += (to[name] - now[name]) * settle
          if (to[name] === 0 && now[name] < 1e-5) now[name] = 0
        }
        turns.wow += (now.wowrate * STEP) / rate
        turns.flutter += (now.flutterrate * STEP) / rate
        slope = (look(now) - delay) / STEP
      }
      delay += slope
      for (let c = 0; c < 2; c++) {
        lines[c].write((input[c] ?? input[0])?.[i] ?? 0)
        if (output[c]) output[c][i] = lines[c].read(delay)
      }
    }
  }
}

export const tape = defineWorklet(
  'tape',
  TAPE_CONTROLS.map((name) => {
    const [defaultValue, minValue, maxValue] = SETTINGS[name]
    return { name, defaultValue, minValue, maxValue }
  }),
  { createLine, createTape },
  `createTape(sampleRate, createLine)`,
)
