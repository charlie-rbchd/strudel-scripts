import * as strudel from '../shared/strudel'
import { defineWorklet, type Param } from '../shared/worklet'
import { createEnvelope, createLimiter, createReverb, randomPan } from './grain-parts'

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
  grainfeedback: [0, 0, 1],
  grainroom: [0, 0, 1],
  grainfreeze: [0, 0, 1],
  grainwear: [0, 0, 1],
} as const
export type GrainControl = keyof typeof SETTINGS
export type GrainSettings = Record<GrainControl, number> & {
  cycle: number // seconds that one takes
  origin: number // the audio time at which some cycle starts, so that the grains are on the beat
  open: number // 0 while the track is muted
  playing: number // 0 while Strudel is stopped
}
export const GRAIN_CONTROLS = Object.keys(SETTINGS) as GrainControl[]
export const grainDefault = (control: GrainControl) => SETTINGS[control][0]
export const grainLimits = (control: GrainControl, value: number) => {
  const [otherwise, from, to] = SETTINGS[control]
  return Number.isFinite(value) ? Math.min(to, Math.max(from, value)) : otherwise
}
// what can be different for each grain, see per-grain.ts
export const EACH = ['graintime', 'grainsize', 'grainpitch', 'grainshape'] as const
export type EachGrain = (typeof EACH)[number]
// their values for the grains that are still to come
export interface GrainValues {
  at: number // the audio time from which they count
  from: number // the number of the first one
  density: number // that they were made for
  values: Partial<Record<EachGrain, number[]>>
}
// Where the beat is. Many cycles at a time, for grains that are more than one apart, but not from the very first: a
// parameter is only exact with small numbers.
export const grainClock = () => {
  const cycle = 1 / strudel.cps()
  const many = 64 * cycle
  return { cycle, origin: (((strudel.startOf(0) ?? 0) % many) + many) % many, playing: strudel.scheduler() ? 1 : 0 }
}

interface Parts {
  createEnvelope: typeof createEnvelope
  createLimiter: typeof createLimiter
  createReverb: typeof createReverb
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
  worn: number // the last sample that it wore out
}

export function createGrains(rate: number, parts: Parts, ask = (_: { grain: number; density: number }) => {}) {
  const MOST = 30 // grains at once
  const LONGEST = 4 * rate // samples of a grain
  const SIZE = 2 ** Math.ceil(Math.log2(10 * rate)) // samples that are recorded, at least 10 seconds
  const EDGE = 256 // samples: grains fade when they get this close to either end of the recording
  const FARTHEST = SIZE - EDGE
  const FADE = 1 / (0.005 * rate)
  const AVERAGE = 1 - Math.exp(-1 / (0.1 * rate))
  const SMOOTH = 1 - Math.exp(-1 / (0.01 * rate))
  const LOWS = 1 - Math.exp((-2 * Math.PI * 40) / rate) // feedback would pile up what is below 40 Hz
  const JUST = 0.05 * rate // samples: a sound that began with the note that freezes it
  const TAIL = 15 * rate // samples until the reverb is over for sure

  const tape = [new Float32Array(SIZE), new Float32Array(SIZE)]
  let head = 0 // where it records next
  let isFrozen = false
  let silent = Infinity // samples since there was something to record
  let age = 0 // samples since that began, after a silence
  let wait = 0 // samples to record before it freezes, when there was nothing
  let recording = 1 // fades to 0 when it freezes
  let grains: Grain[] = []
  let waiting: { left: number; number: number }[] = [] // samples until the next ones start, and their places on the grid
  let alike = 0 // how much of the grains play the same moment, from 0 to 1
  let slot = NaN // of the grid
  let since = Infinity // samples since the last one on the grid
  let [amount, feedback, room, open] = [0, 0, 0, 1]
  let isNew = true
  const around = [0, 0] // the grains and their reverb
  const back = [0, 0] // what goes around of them
  const lows = [0, 0]
  const dull = [0, 0] // what goes around, without its highs
  const both = [0, 0]
  let loud = 0 // compared to what they are made of, on average
  const limitInput = parts.createLimiter(1 / rate, 0.95)
  const limitGrains = parts.createLimiter(1 / (4 * rate), 0.9)
  const limitAround = parts.createLimiter(1 / (4 * rate), 0.9)
  const reverb = parts.createReverb(rate)
  // Playing a frozen piece wears it out, as it does a tape: it loses its highs, and then its sound falls off bit by bit
  let wearing = 0 // how much of the highs a grain takes away as it goes over them
  let flake: { from: number; size: number; depth: number; steps: number } | null = null
  const FLAKE_STEPS = 50 // it falls off little by little, as it would click under a grain that plays it
  let quiet = TAIL // samples since the reverb was on
  let spread = 0 // how much the grains differ

  // values that each grain has for itself
  let lists: GrainValues | undefined
  let coming: GrainValues[] = []
  let isAsked = false
  let isAgain = false
  const listOf = (name: EachGrain) => lists?.values[name]
  const own = (p: GrainSettings, name: EachGrain, number: number) => {
    const list = listOf(name)
    if (!list) return p[name]
    const i = (number - lists!.from) % list.length
    return list[i < 0 ? i + list.length : i]
  }
  const receive = (message: GrainValues | { again: true }) => {
    if ('again' in message) isAgain = true
    else coming.push(message)
  }
  // `end` is the last sample of a block, and `number` the grain it is at
  const update = (p: GrainSettings, end: number, number: number) => {
    for (const list of coming)
      if (list.at * rate < end) {
        lists = list
        isAsked = false
      }
    coming = coming.filter(({ at }) => at * rate >= end)
    if (!lists || isAsked || !(p.graindensity > 0)) return
    const least = Math.min(...Object.values(lists.values).map((list) => list.length))
    if (least === Infinity) return
    const isLate = number < lists.from || number > lists.from + least / 2
    if (!isAgain && !isLate && lists.density === p.graindensity) return
    ask({ grain: number, density: p.graindensity })
    isAsked = true
    isAgain = false
  }
  // the lowest and highest that it can be
  const range = (p: GrainSettings, name: EachGrain) => {
    const list = listOf(name)
    return list ? [Math.min(...list), Math.max(...list)] : [p[name], p[name]]
  }
  const varies = (p: GrainSettings, name: EachGrain) => {
    const [low, high] = range(p, name)
    return high - low
  }

  const start = (settings: GrainSettings, number: number) => {
    const p = { ...settings }
    for (const name of ['graintime', 'grainsize', 'grainpitch', 'grainshape'] as const) p[name] = own(p, name, number)
    const cycle = p.cycle * rate
    const playing = grains.filter(({ leaving }) => leaving === 1)
    if (playing.length >= MOST) playing.reduce((a, b) => (b.left < a.left ? b : a)).leaving -= FADE
    const count = Math.min(MOST, playing.length + 1)
    const speed = 2 ** (p.grainpitch / 12) * (p.grainsize < 0 ? -1 : 1)
    // how fast it gets closer to what is being recorded. It can't catch up with that, or fall off the other end.
    const closer = speed - (recording > 0 ? 1 : 0)
    let length = Math.min(LONGEST, Math.max(0.005 * rate, Math.abs(p.grainsize) * cycle))
    if (closer) length = Math.min(length, (FARTHEST - EDGE) / Math.abs(closer))
    let delay = EDGE + p.graintime * cycle
    delay = Math.min(delay, FARTHEST + Math.min(0, length * closer))
    delay = Math.max(delay, EDGE + Math.max(0, length * closer))
    const same = playing.filter((g) => g.speed === speed && Math.abs(g.delay - delay) < 0.002 * rate)
    alike = same.length / Math.max(1, playing.length)
    grains.push({
      delay,
      speed,
      left: length,
      envelope: parts.createEnvelope(rate, length, p.grainshape),
      pan: parts.randomPan(0.5 * count * Math.min(1, spread)),
      gain: 1 / Math.sqrt(count),
      leaving: 1,
      worn: NaN,
    })
    const apart = p.cycle / p.graindensity // seconds, so that it doesn't wear out faster with more of them
    if (wearing > 0 && !flake && Math.random() < apart * p.grainwear ** 2) {
      const size = Math.round((0.01 + 0.05 * Math.random()) * rate)
      const middle = head - 1 - delay + Math.random() * length * speed
      flake = { from: Math.round(middle - size / 2), size, depth: 0.4 + 0.5 * Math.random(), steps: FLAKE_STEPS }
    }
  }
  const flakeOff = () => {
    if (!flake) return
    for (let i = 0; i < flake.size; i++) {
      const at = (flake.from + i) & (SIZE - 1)
      const kept = 1 - (flake.depth / FLAKE_STEPS) * (1 - Math.cos((2 * Math.PI * i) / flake.size))
      tape[0][at] *= kept
      tape[1][at] *= kept
    }
    if (--flake.steps === 0) flake = null
  }
  // what a grain goes over until it is at a place
  const wearOut = (grain: Grain, to: number, amount: number) => {
    const step = grain.speed < 0 ? -1 : 1
    for (let at = Number.isNaN(grain.worn) ? to : grain.worn + step; (to - at) * step >= 0; at += step)
      for (const data of tape) {
        const i = at & (SIZE - 1)
        data[i] += (0.5 * (data[(at - 1) & (SIZE - 1)] + data[(at + 1) & (SIZE - 1)]) - data[i]) * amount
      }
    grain.worn = to
  }

  // adds a grain to `both`, and returns its level
  const render = (grain: Grain) => {
    grain.delay += (recording > 0 ? 1 : 0) - grain.speed
    grain.left--
    const { delay, pan } = grain
    if (delay < 0 || delay >= SIZE - 4) {
      grain.leaving = 0
      return 0
    }
    const envelope = grain.envelope.next()
    let level = envelope * grain.gain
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
    if (wearing > 0) wearOut(grain, whole, wearing * envelope)
    return level
  }

  // how long ago the grains play from, in samples, when it is frozen
  const reach = (p: GrainSettings) => {
    const cycle = p.cycle * rate
    const [shortest, longest] = range(p, 'grainsize')
    const time = range(p, 'graintime')[1] * cycle
    const size = Math.min(LONGEST, Math.max(-shortest, longest) * cycle)
    const covers = size * 2 ** (range(p, 'grainpitch')[1] / 12)
    return Math.min(FARTHEST, EDGE + (shortest < 0 ? time + covers : Math.max(time, covers)))
  }
  // It doesn't freeze silence, such as when it is on from the start. Then it waits for a sound, and records it first.
  const freeze = (p: GrainSettings, samples: number) => {
    if (p.playing < 0.5) silent = Infinity // so that it doesn't freeze the end of what played before
    if (p.grainfreeze <= 0.5) {
      isFrozen = false
      wait = 0
    } else if (!isFrozen) {
      if (silent >= reach(p) || (age < JUST && !wait)) wait = reach(p)
      else if (wait > 0) wait -= samples
      else isFrozen = true
    }
  }

  const play = (input: Float32Array[], output: Float32Array[], p: GrainSettings, frame: number) => {
    const cycle = p.cycle * rate
    const interval = cycle / p.graindensity // samples
    const numberAt = (sample: number) => Math.floor((sample - p.origin * rate) / interval + 1e-6)
    update(p, frame + output[0].length, numberAt(frame))
    // grains go to the sides once something about them differs
    spread = p.grainjitter + varies(p, 'graintime') + varies(p, 'grainsize')
    spread += varies(p, 'grainpitch') / 24 + varies(p, 'grainshape')
    freeze(p, output[0].length)
    const empty = reach(p)
    const isOpen = !isFrozen || p.open > 0.5 ? 1 : 0
    if (isNew) [amount, feedback, room] = [p.grains, p.grainfeedback, p.grainroom]
    isNew = false
    const isOn = p.grains > 0 && p.graindensity > 0
    const isWearing = isFrozen && recording === 0 && p.grainwear > 0 && p.graindensity > 0
    wearing = isWearing ? Math.min(0.5, (3 * p.grainwear ** 2 * p.cycle) / p.graindensity) : 0
    if (!isWearing) flake = null
    else if (Math.floor(frame / rate / 0.02) !== Math.floor((frame + output[0].length) / rate / 0.02)) flakeOff()
    // and what goes around gets duller and more saturated each time
    const drive = 4 * Math.max(p.grainwear, 0.001)
    const highs = 1 - Math.exp((-2 * Math.PI * 18000 * 0.1 ** p.grainwear) / rate)
    const worn = Math.min(1, p.grainwear * 20)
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
        const gain = feedback * feedback * 3
        const [l, r] = [left + back[0] * gain, right + back[1] * gain]
        const isHeard = Math.abs(l) > 1e-4 || Math.abs(r) > 1e-4
        if (isHeard && silent >= empty) age = 0
        silent = isHeard ? 0 : silent + 1
        age++
        const level = limitInput(l, r) * recording
        tape[0][head] = l * level
        tape[1][head] = r * level
        head = (head + 1) & (SIZE - 1)
      }

      since++
      if (isOn) {
        const now = numberAt(frame + i)
        // not for each step that a turning knob skips
        if (now !== slot && since > 0.6 * interval) {
          if (!Number.isNaN(slot)) waiting.push({ left: p.grainjitter * Math.random() * interval, number: now })
          since = 0
        }
        slot = now
      }
      if (waiting.length) {
        for (const { left, number } of waiting) if (left < 1) start(p, number)
        waiting = waiting.filter(({ left }) => left >= 1)
        for (const one of waiting) one.left--
      }

      both[0] = both[1] = 0
      let isOver = false
      let [sum, squares] = [0, 0]
      for (const grain of grains) {
        const level = render(grain)
        sum += level
        squares += level * level
        isOver ||= grain.leaving <= 0 || grain.envelope.isDone()
      }
      if (isOver) grains = grains.filter(({ leaving, envelope }) => leaving > 0 && !envelope.isDone())
      // Grains of the same moment add up, and others only do so in part. Either way, they don't get louder than what they
      // are made of. They are heard twice as loud, see `wet`. It goes by the average, which leaves each grain its shape.
      loud += (2 * (alike * sum + (1 - alike) * Math.sqrt(squares)) - loud) * AVERAGE
      if (loud > 1) for (let c = 0; c < 2; c++) both[c] /= loud
      const [grainsLeft, grainsRight] = both

      let wet = 2 * amount * (2 - amount) * open
      wet *= limitGrains(both[0] * wet, both[1] * wet) // as loud as they are heard, or they would still get too loud
      const dry = (1 - amount) * (1 + amount)
      both[0] = left * dry + both[0] * wet
      both[1] = right * dry + both[1] * wet
      const [heardLeft, heardRight] = both
      const mix = room * room * 0.9
      const tail = 0.3 + 0.6 * room ** 3
      if (quiet < TAIL) reverb(both, mix, tail)
      // The reverb goes around too, so what the grains do to the pitch happens again to its tail: a shimmer. The larger
      // the room, the more it adds up, so that comes off. And a tone that the room favors could still get too loud.
      const without = (1 - mix) * (1 + mix)
      const share = room > 0 ? (1 - tail * tail) * limitAround(both[0], both[1]) ** 2 : 0
      around[0] = grainsLeft * without + (both[0] - heardLeft * without) * share
      around[1] = grainsRight * without + (both[1] - heardRight * without) * share
      for (let c = 0; c < 2; c++) {
        lows[c] += (around[c] - lows[c]) * LOWS
        back[c] = around[c] - lows[c]
        dull[c] += (Math.tanh(back[c] * drive) / drive - dull[c]) * highs
        back[c] += (dull[c] - back[c]) * worn
      }
      output[0][i] = both[0]
      if (output[1]) output[1][i] = both[1]
    }
  }
  return Object.assign(play, { receive })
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
    param('playing', [1, 0, 1]),
  ],
  { createEnvelope, createLimiter, createReverb, randomPan, createGrains },
  `createGrains(sampleRate, { createEnvelope, createLimiter, createReverb, randomPan }, (m) => this.port.postMessage(m))`,
)
