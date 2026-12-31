import * as strudel from '../shared/strudel'
import { defineWorklet, type Param } from '../shared/worklet'
import { createEnvelope, createLimiter, randomPan } from './grain-parts'
import { createLoop } from './loop'
import type { LoopAnswer } from './loops'
import { createReel, type ReelMessage } from './reel'

// Grains: records what comes in, and plays many short pieces of it at once. After Beads, a module by Mutable
// Instruments. Where it says so in grain-parts.ts, the code is from there too. Its tape can also be a loop that everything
// new is added to, see loop.ts.
//
// It runs in an audio worklet (see worklet.ts), so it can't use anything from outside the function.
const SETTINGS = {
  grains: [0, 0, 1], // default, from, to
  graindensity: [16, 0, 256], // in a cycle
  grainjitter: [0, 0, 1],
  graindelay: [0, 0, 1000], // cycles
  grainseek: [-1, -1, 1], // in the loop. Below 0, it goes by graindelay.
  grainsize: [0.25, -1000, 1000], // cycles
  grainpitch: [0, -48, 48], // semitones
  grainshape: [0.5, 0, 1],
  grainfeedback: [0, 0, 1],
  grainfreeze: [0, 0, 1],
  loopwear: [0, 0, 1],
  looper: [0, 0, 1],
  looprecord: [1, 0, 1], // below 0.5, nothing is recorded
  looprounds: [0, 0, 1000], // times around, after which it stops recording. At 0 it goes on.
  looptime: [4, 0, 1000], // cycles
  looplevel: [1, 0, 2],
  loopclear: [0, 0, 1], // empties the loop each time it gets to 0.5
} as const
export type GrainControl = keyof typeof SETTINGS
export type GrainSettings = Record<GrainControl, number> & {
  cycle: number // seconds that one takes
  origin: number // the audio time at which some cycle starts, so that the grains are on the beat
  open: number // 0 while the track is muted
  playing: number // 0 while Strudel is stopped
  latency: number // seconds by which the sound comes later than it was played
}
export const GRAIN_CONTROLS = Object.keys(SETTINGS) as GrainControl[]
export const grainDefault = (control: GrainControl) => SETTINGS[control][0]
export const grainLimits = (control: GrainControl, value: number) => {
  const [otherwise, from, to] = SETTINGS[control]
  return Number.isFinite(value) ? Math.min(to, Math.max(from, value)) : otherwise
}
// what can be different for each grain, see per-grain.ts
export const EACH = ['graindelay', 'grainseek', 'grainsize', 'grainpitch', 'grainshape'] as const
export type EachGrain = (typeof EACH)[number]
// their values for the grains that are still to come
export interface GrainValues {
  at: number // the audio time from which they count
  from: number // the number of the first one
  density: number // that they were made for
  values: Partial<Record<EachGrain, number[]>>
}
// Where the beat is. Many cycles at a time, for grains that are more than one apart and loops of 3 or 4 cycles and the
// like, but not from the very first: a parameter is only exact with small numbers.
export const grainClock = () => {
  const cycle = 1 / strudel.cps()
  const many = 192 * cycle
  return { cycle, origin: (((strudel.startOf(0) ?? 0) % many) + many) % many, playing: strudel.scheduler() ? 1 : 0 }
}

interface Parts {
  createEnvelope: typeof createEnvelope
  createLimiter: typeof createLimiter
  createLoop: typeof createLoop
  createReel: typeof createReel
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

export function createGrains(
  rate: number,
  parts: Parts,
  ask = (_: { grain: number; density: number } | LoopAnswer) => {},
) {
  const MOST = 30 // grains at once
  const LONGEST = 4 * rate // samples of a grain
  const SIZE = 2 ** Math.ceil(Math.log2(40 * rate)) // samples that are recorded, at least 40 seconds
  const EDGE = 256 // samples: grains fade when they get this close to either end of the recording
  const FARTHEST = SIZE - EDGE
  const FADE = 1 / (0.005 * rate)
  const AVERAGE = 1 - Math.exp(-1 / (0.1 * rate))
  const SMOOTH = 1 - Math.exp(-1 / (0.01 * rate))
  const LOWS = 1 - Math.exp((-2 * Math.PI * 40) / rate) // feedback would pile up what is below 40 Hz
  const JUST = 0.05 * rate // samples: a sound that began with the note that freezes it
  const OFFSET = 1 - Math.exp((-2 * Math.PI * 5) / rate) // which `pulse` can have, and would pile up too
  const EARLY = 0.005 * rate // samples: the first note may start this much before it hears that Strudel plays

  const tape = [new Float32Array(SIZE), new Float32Array(SIZE)]
  let head = 0 // where it records next
  let until = NaN // the audio time of that, in samples
  let there = SIZE // samples behind it that can be played
  let stopped = 0 // samples since Strudel was
  let isFrozen = false
  let wasUsed = false
  let wasHeld = false
  let started: number | null = null // for looprounds: the audio time at which it began, in samples
  let lead = 0 // samples by which it ends earlier
  let isOver = false // until it is asked to record again
  let isHeld = false // nothing is recorded, as it is frozen or by looprecord
  let late = Infinity // samples since it should be held. What was played until then still has to come in.
  let early = 0 // samples that were played before it went on
  let silent = Infinity // samples since there was something to record
  let age = 0 // samples since that began, after a silence
  let wait = 0 // samples to record before it freezes, when there was nothing
  let recording = 1 // fades to 0 when it freezes
  let grains: Grain[] = []
  let waiting: { left: number; number: number }[] = [] // samples until the next ones start, and their places on the grid
  let alike = 0 // how much of the grains play the same moment, from 0 to 1
  let slot = NaN // of the grid
  let since = Infinity // samples since the last one on the grid
  let [amount, feedback, open] = [0, 0, 1]
  let isNew = true
  const back = [0, 0] // what goes around of them
  const lows = [0, 0]
  const dull = [0, 0] // what goes around, without its highs
  const both = [0, 0]
  let loud = 0 // compared to what they are made of, on average
  const loop = parts.createLoop(rate, tape)
  const reel = parts.createReel(rate, tape, ask)
  let keep = 0 // how much of the loop stays
  let isAdded = false // whether there is something in it that can be undone
  let quiet = 0 // samples that were recorded since then
  let resumed: number | null = null // how long ago recording went on after it was frozen, in samples that were recorded
  let begun: number | null = null // the same, for the time that something was last added
  // Each time around in which something was added is a layer, and so is each time that recording went on
  let layers = 0 // that are done
  let isFilled = false // whether there is something in the one that is recorded now
  let from: number | null = null // the audio time at which that began, in samples
  let [first, last] = [0, 0] // how many there were when recording went on: now, and when something was last added
  let told = ''
  let wasClear = false
  let cleared: { there: number; since: number; layers: number } | null = null // what there was to play, and how long ago, for undo
  let volume = 1 // and how loud it is heard
  let whole = 0 // how much more of it is recorded, after a time in which nothing faded
  const old = [0, 0] // what comes back of it
  const oldDull = [0, 0]
  const offset = [0, 0]
  // What was sung is recorded where it belongs, which is before what plays now. `enter` is 0 while that moves.
  let latency = 0 // samples
  let enter = 1
  const limitEarlier = parts.createLimiter(1 / rate, 0.95)
  const limitLoop = parts.createLimiter(1 / rate, 0.95)
  const limitInput = parts.createLimiter(1 / rate, 0.95)
  const limitGrains = parts.createLimiter(1 / (4 * rate), 0.9)
  // Playing a frozen piece wears it out, as it does a tape: it loses its highs, and then its sound falls off bit by bit
  let wearing = 0 // how much of the highs a grain takes away as it goes over them
  let flake: { from: number; size: number; depth: number; steps: number } | null = null
  const FLAKE_STEPS = 50 // it falls off little by little, as it would click under a grain that plays it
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
  const receive = (message: GrainValues | { again: true } | { undo: true } | ReelMessage) => {
    if ('again' in message) isAgain = true
    else if ('undo' in message) {
      const layer = loop.layer(quiet + latency)
      let undone: boolean
      if (cleared && (!isAdded || cleared.since <= layer)) {
        const before = Math.min(SIZE, cleared.there + cleared.since)
        undone = loop.undo(head, before, cleared.since)
        if (undone) there = before
        if (undone) {
          layers = cleared.layers
          isFilled = false
          cleared = null
        }
      } else {
        // all that was added since recording went on, or only the last time around when that is too long ago
        const undo = (since: number) => loop.undo(head, there, since)
        const isAll = keep > 0 && isAdded && begun !== null && undo(begun + latency)
        undone = isAll || (keep > 0 && isAdded && undo(layer))
        if (undone) layers = isAll ? last : isFilled ? layers : Math.max(0, layers - 1)
        if (undone) isFilled = false
      }
      if (undone) isAdded = false
      if (undone) {
        reel.changed()
        reel.done()
      }
      if (undone) enter = 0 // a note that goes on is added again, from here
      ask({ undone })
    } else if ('reel' in message || 'load' in message || 'save' in message || 'mark' in message) reel.receive(message)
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
    for (const name of ['graindelay', 'grainseek', 'grainsize', 'grainpitch', 'grainshape'] as const)
      p[name] = own(p, name, number)
    const cycle = p.cycle * rate
    const playing = grains.filter(({ leaving }) => leaving === 1)
    if (playing.length >= MOST) playing.reduce((a, b) => (b.left < a.left ? b : a)).leaving -= FADE
    const count = Math.min(MOST, playing.length + 1)
    const speed = 2 ** (p.grainpitch / 12) * (p.grainsize < 0 ? -1 : 1)
    // how fast it gets closer to what is being recorded. It can't catch up with that, or fall off the other end.
    const closer = speed - (recording > 0 ? 1 : 0)
    let length = Math.min(LONGEST, Math.max(0.005 * rate, Math.abs(p.grainsize) * cycle))
    if (closer) length = Math.min(length, (FARTHEST - EDGE) / Math.abs(closer))
    let delay = EDGE + p.graindelay * cycle
    if (p.grainseek >= 0) {
      const size = loop.length()
      const ago = until - 1 - p.origin * rate - p.grainseek * size
      delay = ago - Math.floor(ago / size) * size
      if (delay < EDGE + latency + Math.max(0, length * closer)) delay += size // that isn't there yet, or not for long enough
    }
    delay = Math.min(delay, FARTHEST + Math.min(0, length * closer))
    delay = Math.max(delay, EDGE + latency + Math.max(0, length * closer))
    if (delay - Math.max(0, length * speed) > there) return // from before Strudel stopped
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
    if (wearing > 0 && !flake && Math.random() < apart * p.loopwear ** 2) {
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
    const time = range(p, 'graindelay')[1] * cycle
    const size = Math.min(LONGEST, Math.max(-shortest, longest) * cycle)
    const covers = size * 2 ** (range(p, 'grainpitch')[1] / 12)
    const played = EDGE + (shortest < 0 ? time + covers : Math.max(time, covers))
    const isSeeking = range(p, 'grainseek')[1] >= 0
    return Math.min(FARTHEST, Math.max(played, p.looper > 0 || isSeeking ? loop.length() : 0))
  }
  // It doesn't freeze silence, such as when it is on from the start. Then it waits for a sound, and records it first.
  const freeze = (p: GrainSettings, samples: number) => {
    if (p.playing < 0.5) silent = Infinity // so that it doesn't freeze the end of what played before
    if (p.grainfreeze <= 0.5) {
      isFrozen = false
      wait = 0
    } else if (!isFrozen && p.looprecord > 0.5) {
      if (silent >= reach(p) || (age < JUST && !wait)) wait = reach(p)
      else if (wait > 0) wait -= samples
      else isFrozen = true
    }
  }

  // goes on in time with recording
  const thaw = () => {
    const moved = loop.resume(head, there, keep > 0)
    if (moved) whole = 1 - keep
    head = (head + moved) & (SIZE - 1)
    there = Math.min(SIZE, there + moved)
    quiet += moved
    if (cleared) cleared.since += moved
    if (begun !== null) begun += moved
    resumed = 0
    early = latency
    for (const grain of grains) grain.delay += moved
  }
  const endLayer = () => {
    if (isFilled) layers++
    isFilled = false
  }
  const forgetLayers = () => {
    layers = 0
    isFilled = false
    from = null
  }
  // tells which layer is recorded, when that changes
  const countLayers = (isOn: boolean, frame: number) => {
    const length = loop.length()
    if (!isOn) from = null
    else if (from === null) {
      endLayer()
      from = frame
      first = layers
    } else
      while (frame - from >= length) {
        from += length
        endLayer()
      }
    const layer = from === null ? null : { number: layers + 1, start: from / rate, seconds: length / rate }
    if (told === (told = JSON.stringify(layer))) return
    ask({ layer })
  }
  // It fades out as it ends, over where it faded in. If it was recording already, that has to be before there.
  const countRounds = (p: GrainSettings, frame: number, size: number) => {
    if (p.looprecord <= 0.5 || p.looprounds === 0 || p.looper === 0 || p.playing <= 0.5) {
      started = null
      isOver = false
      return
    }
    if (started === null) lead = recording > 0 ? 1 / FADE + size : 0
    started ??= frame
    if (isOver || frame - started < p.looprounds * loop.length() - lead) return
    isOver = true
    ask({ over: true })
  }
  // It is empty at once, each time that this gets to 1
  const clear = (p: GrainSettings) => {
    const isAsked = p.loopclear > 0.5
    if (isAsked === wasClear) return
    wasClear = isAsked
    if (!isAsked) return
    if (recording === 0) thaw()
    if (there > 0) cleared = { there, since: 0, layers: layers + (isFilled ? 1 : 0) }
    loop.leave(head, there)
    there = 0
    loop.arrive(head, there)
    isAdded = false
    resumed = begun = null
    forgetLayers()
    started = null
    isOver = false
    reel.changed()
    reel.done()
    // when it is frozen, it first records something new
    isFrozen = false
    silent = Infinity
  }

  const record = (at: number, left: number, right: number, limit: typeof limitInput) => {
    const level = limit(left, right)
    tape[0][at] = left * level
    tape[1][at] = right * level
  }

  const play = (input: Float32Array[], output: Float32Array[], p: GrainSettings, frame: number) => {
    const cycle = p.cycle * rate
    const interval = cycle / p.graindensity // samples
    const numberAt = (sample: number) => Math.floor((sample - p.origin * rate) / interval + 1e-6)
    update(p, frame + output[0].length, numberAt(frame))
    // grains go to the sides once something about them differs
    spread = p.grainjitter + varies(p, 'graindelay') + varies(p, 'grainseek') + varies(p, 'grainsize')
    spread += varies(p, 'grainpitch') / 24 + varies(p, 'grainshape')
    loop.set(p.looptime * cycle)
    // It records before it is heard. When it then comes in without recording, that doesn't count.
    const isUsed = p.looper > 0 || p.grains > 0
    if ((isNew || (isUsed && !wasUsed)) && recording > 0 && p.looprecord <= 0.5) {
      recording = there = 0
      until = frame
      late = Infinity
      isAdded = false
      cleared = resumed = begun = null
      forgetLayers()
    }
    wasUsed = isUsed
    const place = {
      head,
      until: Number.isNaN(until) ? frame : until,
      origin: p.origin * rate,
      there,
      length: loop.length(),
    }
    if (isHeld && recording === 0 && !wasHeld) reel.done()
    wasHeld = isHeld && recording === 0
    if (reel.isBusy()) loop.leave(head, there)
    const change = reel.step(place, frame, output[0].length, p.looper > 0, p.playing > 0.5)
    if (change.there !== undefined) {
      there = change.there
      isAdded = false
      cleared = resumed = begun = null
      forgetLayers()
      if (!change.isOnTime) loop.arrive(head, there)
      // it is empty, so it records again, as after a clear
      if (there === 0) {
        started = null
        isOver = false
      }
      // it is a sound that can be frozen
      if (change.isLoaded) [silent, age, wait] = [0, Infinity, 0]
    }
    clear(p)
    freeze(p, output[0].length)
    countRounds(p, frame, output[0].length)
    const isRecording = p.looprecord > 0.5 && !isFrozen && !isOver
    late = isRecording ? 0 : late + output[0].length
    // The loop starts over after a stop, without what rings then. What comes later counts, as a fill may be the first
    // to need it.
    stopped = p.playing > 0.5 ? 0 : stopped + output[0].length
    if (stopped > 0 && stopped < rate) there = Math.min(there, EARLY)
    if (stopped > 0) {
      cleared = resumed = begun = null
      forgetLayers()
    }
    countLayers(isRecording && p.looper > 0 && !stopped, frame)
    const empty = reach(p)
    const isOpen = p.open > 0.5 || !(isFrozen || !isRecording || p.looper > 0) ? 1 : 0
    if (isNew) [amount, feedback, keep, volume] = [p.grains, p.grainfeedback, p.looper, p.looplevel]
    const wantedLatency = Math.round(p.latency * rate)
    if (isNew) latency = wantedLatency
    isHeld = late > latency
    // it isn't measured the same each time
    const isMoving = Math.abs(wantedLatency - latency) > (wantedLatency > 0 ? 0.003 * rate : 0)
    isNew = false
    const isOn = p.grains > 0 && p.graindensity > 0
    const isWearing = isHeld && recording === 0 && p.loopwear > 0 && p.graindensity > 0
    wearing = isWearing ? Math.min(0.5, (3 * p.loopwear ** 2 * p.cycle) / p.graindensity) : 0
    if (!isWearing) flake = null
    else if (Math.floor(frame / rate / 0.02) !== Math.floor((frame + output[0].length) / rate / 0.02)) flakeOff()
    // and what goes around gets duller and more saturated each time
    const drive = 4 * Math.max(p.loopwear, 0.001)
    const highs = 1 - Math.exp((-2 * Math.PI * 18000 * 0.1 ** p.loopwear) / rate)
    const worn = Math.min(1, p.loopwear * 20)

    for (let i = 0; i < output[0].length; i++) {
      amount += (p.grains - amount) * SMOOTH
      if (p.grains === 0 && amount < 1e-5) amount = 0 // then the sound passes as it is
      feedback += (p.grainfeedback - feedback) * SMOOTH
      open += Math.min(FADE, Math.max(-FADE, isOpen - open))

      const left = input[0]?.[i] ?? 0
      const right = (input[1] ?? input[0])?.[i] ?? 0
      keep += (p.looper - keep) * SMOOTH
      if (Math.abs(p.looper - keep) < 1e-5) keep = p.looper // so that nothing fades at 1
      volume += (p.looplevel - volume) * SMOOTH
      if (recording === 0 && !isHeld) thaw()
      recording = Math.min(1, Math.max(0, recording + (isHeld ? -FADE : FADE)))
      if (keep > 0) {
        const next = loop.next(head, there)
        for (let c = 0; c < 2; c++) {
          oldDull[c] += (Math.tanh(next[c] * drive) / drive - oldDull[c]) * highs
          old[c] = next[c] + (oldDull[c] - next[c]) * worn
        }
        whole -= whole * SMOOTH
        if (recording === 0) loop.hold(head, there)
      } else {
        old[0] = old[1] = 0
        if (recording === 0) loop.pass()
      }
      offset[0] += (left - offset[0]) * OFFSET
      offset[1] += (right - offset[1]) * OFFSET
      if (recording > 0) {
        const gain = feedback * feedback * 3
        if (isMoving && enter === 0) latency = wantedLatency
        enter = Math.min(1, Math.max(0, enter + (isMoving && latency !== wantedLatency ? -FADE : FADE)))
        if (early > 0) {
          early--
          enter = 0
        }
        const inLeft = (left - offset[0]) * recording * enter
        const inRight = (right - offset[1]) * recording * enter
        const l = back[0] * gain * recording + old[0] * (keep + whole)
        const r = back[1] * gain * recording + old[1] * (keep + whole)
        const isHeard = Math.abs(l + inLeft) > 1e-4 || Math.abs(r + inRight) > 1e-4
        if (isHeard && silent >= empty) age = 0
        silent = isHeard ? 0 : silent + 1
        age++
        const isAdding =
          Math.abs(l - old[0] * (keep + whole) + inLeft) + Math.abs(r - old[1] * (keep + whole) + inRight) > 1e-3
        quiet = isAdding ? 0 : quiet + 1
        isAdded ||= isAdding
        if (isAdding) {
          begun = resumed
          last = first
          isFilled ||= from !== null // not what came in just before the loop
        }
        if (isAdding || (isHeard && keep < 1)) reel.changed()
        if (latency > 0) {
          record(head, l, r, limitInput)
          const at = (head - latency) & (SIZE - 1)
          record(at, tape[0][at] + inLeft, tape[1][at] + inRight, limitEarlier)
        } else record(head, l + inLeft, r + inRight, limitInput)
        head = (head + 1) & (SIZE - 1)
        until = frame + i + 1
        there = Math.min(SIZE, there + 1)
        if (cleared) cleared.since++
        if (resumed !== null) resumed++
        if (begun !== null) begun++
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
      for (let c = 0; c < 2; c++) {
        lows[c] += (both[c] - lows[c]) * LOWS
        back[c] = both[c] - lows[c]
        dull[c] += (Math.tanh(back[c] * drive) / drive - dull[c]) * highs
        back[c] += (dull[c] - back[c]) * worn
      }

      let wet = 2 * amount * (2 - amount) * open
      wet *= limitGrains(both[0] * wet, both[1] * wet) // as loud as they are heard, or they would still get too loud
      let dry = (1 - amount) * (1 + amount)
      const [loopLeft, loopRight] = [0, 1].map((c) => (old[c] + loop.rest[c]) * keep * volume)
      // as for what is recorded, or it would get too loud
      if (keep > 0) dry *= 1 + (limitLoop(left + loopLeft, right + loopRight) - 1) * Math.min(1, 20 * keep)
      output[0][i] = (left + loopLeft * open) * dry + both[0] * wet
      if (output[1]) output[1][i] = (right + loopRight * open) * dry + both[1] * wet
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
    param('latency', [0, 0, 1]),
  ],
  { createEnvelope, createLimiter, createLoop, createReel, randomPan, createGrains },
  `createGrains(sampleRate, { createEnvelope, createLimiter, createLoop, createReel, randomPan }, (m) => this.port.postMessage(m))`,
)
