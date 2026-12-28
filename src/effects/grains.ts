import * as strudel from '../shared/strudel'
import { defineWorklet, type Param } from '../shared/worklet'
import { createEnvelope, createLimiter, createReverb, randomAround, randomPan } from './grain-parts'

// Grains: records what comes in, and plays many short pieces of it at once. After Beads, a module by Mutable
// Instruments. Where it says so in grain-parts.ts, the code is from there too.
//
// It runs in an audio worklet (see worklet.ts), so it can't use anything from outside the function.
const SETTINGS = {
  grains: [0, 0, 1], // default, from, to
  graindensity: [16, 0, 256], // in a cycle
  grainjitter: [0, 0, 1],
  graintime: [0, 0, 1000], // cycles
  grainsize: [0.25, -1000, 1000], // cycles
  grainpitch: [0, -48, 48], // semitones
  grainshape: [0.5, 0, 1],
  graintimerand: [0, 0, 1000], // cycles
  grainpitchrand: [0, 0, 48], // semitones
  grainfeedback: [0, 0, 1],
  grainroom: [0, 0, 1],
  grainfreeze: [0, 0, 1],
} as const
export type GrainControl = keyof typeof SETTINGS
export type GrainSettings = Record<GrainControl, number> & {
  cycle: number // seconds that one takes
  origin: number // the audio time at which some cycle starts, so that the grains are on the beat
  open: number // 0 while the track is muted
}
export const GRAIN_CONTROLS = Object.keys(SETTINGS) as GrainControl[]
export const grainDefault = (control: GrainControl) => SETTINGS[control][0]
export const clampGrain = (control: GrainControl, value: unknown) => {
  const [otherwise, from, to] = SETTINGS[control]
  const number = Number(value ?? otherwise)
  return Number.isFinite(number) ? Math.min(to, Math.max(from, number)) : otherwise
}
// Where the beat is. Many cycles at a time, for grains that are more than one apart, but not from the very first: a
// parameter is only exact with small numbers.
export const grainClock = () => {
  const cycle = 1 / strudel.cps()
  const many = 64 * cycle
  return { cycle, origin: (((strudel.startOf(0) ?? 0) % many) + many) % many }
}

interface Parts {
  createEnvelope: typeof createEnvelope
  createLimiter: typeof createLimiter
  createReverb: typeof createReverb
  randomAround: typeof randomAround
  randomPan: typeof randomPan
}
interface Grain {
  delay: number // samples behind the newest one
  speed: number
  left: number // samples until it ends
  envelope: ReturnType<typeof createEnvelope>
  pan: number[]
  gain: number
  leaving: number // from 1 to 0 while it makes room for another
}

export function createGrains(rate: number, parts: Parts) {
  const MOST = 30 // grains at once
  const LONGEST = 4 * rate // samples of a grain
  const SIZE = 2 ** Math.ceil(Math.log2(10 * rate)) // samples that are recorded, at least 10 seconds
  const EDGE = 256 // samples: grains fade when they get this close to either end of the recording
  const FARTHEST = SIZE - EDGE
  const FADE = 1 / (0.005 * rate)
  const SMOOTH = 1 - Math.exp(-1 / (0.01 * rate))
  const LOWS = 1 - Math.exp((-2 * Math.PI * 40) / rate) // feedback would pile up what is below 40 Hz
  const TAIL = 15 * rate // samples until the reverb is over for sure

  const tape = [new Float32Array(SIZE), new Float32Array(SIZE)]
  let head = 0 // where it records next
  let recording = 1 // fades to 0 when it freezes
  let grains: Grain[] = []
  let waiting: number[] = [] // samples until the next ones start
  let slot = NaN // of the grid
  let since = Infinity // samples since the last one on the grid
  let [amount, feedback, room, open] = [0, 0, 0, 1]
  let isNew = true
  const back = [0, 0] // what goes around
  const lows = [0, 0]
  const both = [0, 0]
  const limitInput = parts.createLimiter(1 / rate, 0.95)
  const limitGrains = parts.createLimiter(1 / (4 * rate), 0.9)
  const reverb = parts.createReverb(rate)
  let quiet = TAIL // samples since the reverb was on

  const start = (p: GrainSettings) => {
    const cycle = p.cycle * rate
    const playing = grains.filter(({ leaving }) => leaving === 1)
    if (playing.length >= MOST) playing.reduce((a, b) => (b.left < a.left ? b : a)).leaving -= FADE
    const count = Math.min(MOST, playing.length + 1)
    const spread = p.grainjitter + p.graintimerand + p.grainpitchrand / 24
    const speed = 2 ** ((p.grainpitch + p.grainpitchrand * parts.randomAround()) / 12) * (p.grainsize < 0 ? -1 : 1)
    // how fast it gets closer to what is being recorded. It can't catch up with that, or fall off the other end.
    const closer = speed - (recording > 0 ? 1 : 0)
    let length = Math.min(LONGEST, Math.max(0.005 * rate, Math.abs(p.grainsize) * cycle))
    if (closer) length = Math.min(length, (FARTHEST - EDGE) / Math.abs(closer))
    let delay = EDGE + (p.graintime + p.graintimerand * Math.random()) * cycle
    delay = Math.min(delay, FARTHEST + Math.min(0, length * closer))
    delay = Math.max(delay, EDGE + Math.max(0, length * closer))
    grains.push({
      delay,
      speed,
      left: length,
      envelope: parts.createEnvelope(rate, length, p.grainshape),
      pan: parts.randomPan(0.5 * count * Math.min(1, spread)),
      gain: 1 / Math.sqrt(count),
      leaving: 1,
    })
  }

  // adds a grain to `both`
  const render = (grain: Grain) => {
    grain.delay += (recording > 0 ? 1 : 0) - grain.speed
    grain.left--
    const { delay, pan } = grain
    if (delay < 0 || delay >= SIZE - 4) {
      grain.leaving = 0
      return
    }
    let level = grain.envelope.next() * grain.gain
    const near = Math.min(delay, SIZE - 4 - delay) / EDGE
    if (near < 1) level *= near * near * (3 - 2 * near)
    if (grain.leaving < 1) level *= grain.leaving = Math.max(0, grain.leaving - FADE)

    const place = head - 1 - delay + SIZE
    const whole = Math.floor(place)
    const part = place - whole
    const read = (data: Float32Array) => {
      const a = data[(whole - 1) & (SIZE - 1)]
      const b = data[whole & (SIZE - 1)]
      const c = data[(whole + 1) & (SIZE - 1)]
      const d = data[(whole + 2) & (SIZE - 1)]
      return b + 0.5 * part * (c - a + part * (2 * a - 5 * b + 4 * c - d + part * (3 * (b - c) + d - a)))
    }
    const left = read(tape[0]) * level
    const right = read(tape[1]) * level
    both[0] += left * pan[0] + right * pan[1]
    both[1] += left * pan[2] + right * pan[3]
  }

  return function play(input: Float32Array[], output: Float32Array[], p: GrainSettings, frame: number) {
    const cycle = p.cycle * rate
    const isFrozen = p.grainfreeze > 0.5
    const isOpen = !isFrozen || p.open > 0.5 ? 1 : 0
    if (isNew) [amount, feedback, room] = [p.grains, p.grainfeedback, p.grainroom]
    isNew = false
    const isOn = p.grains > 0 && p.graindensity > 0
    const interval = cycle / p.graindensity // samples
    quiet = p.grainroom > 0 ? 0 : quiet + output[0].length

    for (let i = 0; i < output[0].length; i++) {
      amount += (p.grains - amount) * SMOOTH
      if (p.grains === 0 && amount < 1e-5) amount = 0 // then the sound passes as it is
      feedback += (p.grainfeedback - feedback) * SMOOTH
      room += (p.grainroom - room) * SMOOTH
      if (p.grainroom === 0 && room < 1e-5) room = 0
      open += Math.min(FADE, Math.max(-FADE, isOpen - open))

      const left = input[0]?.[i] ?? 0
      const right = (input[1] ?? input[0])?.[i] ?? 0
      recording = Math.min(1, Math.max(0, recording + (isFrozen ? -FADE : FADE)))
      if (recording > 0) {
        const around = feedback * feedback * 3
        const [l, r] = [left + back[0] * around, right + back[1] * around]
        const level = limitInput(l, r) * recording
        tape[0][head] = l * level
        tape[1][head] = r * level
        head = (head + 1) & (SIZE - 1)
      }

      since++
      if (isOn) {
        const now = Math.floor((frame + i - p.origin * rate) / interval + 1e-6)
        // not for each step that a turning knob skips
        if (now !== slot && since > 0.6 * interval) {
          if (!Number.isNaN(slot)) waiting.push(p.grainjitter * Math.random() * interval)
          since = 0
        }
        slot = now
      }
      if (waiting.length) {
        for (const wait of waiting) if (wait < 1) start(p)
        waiting = waiting.filter((wait) => wait >= 1).map((wait) => wait - 1)
      }

      both[0] = both[1] = 0
      let isOver = false
      for (const grain of grains) {
        render(grain)
        isOver ||= grain.leaving <= 0 || grain.envelope.isDone()
      }
      if (isOver) grains = grains.filter(({ leaving, envelope }) => leaving > 0 && !envelope.isDone())
      for (let c = 0; c < 2; c++) {
        lows[c] += (both[c] - lows[c]) * LOWS
        back[c] = both[c] - lows[c]
      }

      const wet = 2 * amount * (2 - amount) * open * limitGrains(both[0], both[1])
      const dry = (1 - amount) * (1 + amount)
      both[0] = left * dry + both[0] * wet
      both[1] = right * dry + both[1] * wet
      if (quiet < TAIL) reverb(both, room * room * 0.9, 0.3 + 0.6 * room ** 3)
      output[0][i] = both[0]
      if (output[1]) output[1][i] = both[1]
    }
  }
}

const param = (name: string, [defaultValue, minValue, maxValue]: readonly number[]): Param => ({
  name,
  defaultValue,
  minValue,
  maxValue,
})
export const grains = defineWorklet(
  'grains',
  [
    ...GRAIN_CONTROLS.map((name) => param(name, SETTINGS[name])),
    param('cycle', [2, 0.01, 1000]),
    param('origin', [0, 0, 100000]),
    param('open', [1, 0, 1]),
  ],
  { createEnvelope, createLimiter, createReverb, randomAround, randomPan, createGrains },
  `createGrains(sampleRate, { createEnvelope, createLimiter, createReverb, randomAround, randomPan })`,
)
