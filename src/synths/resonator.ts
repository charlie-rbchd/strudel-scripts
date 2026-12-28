/*!
 * The resonators are ported to TypeScript from Rings: https://github.com/pichenettes/eurorack/tree/master/rings
 *
 * Copyright 2015 Emilie Gillet (emilie.o.gillet@gmail.com)
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
 * documentation files (the "Software"), to deal in the Software without restriction, including without limitation the
 * rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit
 * persons to whom the Software is furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all copies or substantial portions of the
 * Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE
 * WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR
 * COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR
 * OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
 */
import { defineWorklet } from '../shared/worklet'

// One note of a plucked string, or of something that is struck. A short burst rings in a tuned resonator:
// - modal: a filter for each partial, for bars, plates and bells
// - string: a delay that repeats, as long as one cycle of the note
// - sympathetic: eight of those, of which the first is plucked and the others ring along
//
// It runs in an audio worklet (see worklet.ts), so these can't use anything from outside of themselves.

export type Model = 'modal' | 'string' | 'sympathetic'
type Values = ArrayLike<number> // one for each sample, or a single one for all of them
export interface ResonatorParams {
  frequency: Values
  detune: Values // cents
  glide: Values // cents too, from the note before
  structure: number // these go from 0 to 1
  brightness: number
  damping: number
  position: number
  level: number
}

// From stmlib: resonates at `f`, a fraction of the sample rate
export function createFilter() {
  let [g, r, h] = [0, 1, 1]
  let [a, b] = [0, 0]
  let low = 0
  return {
    tune(f: number, q: number) {
      g = Math.tan(Math.PI * Math.min(0.497, f))
      r = 1 / q
      h = 1 / (1 + r * g + g * g)
    },
    lowpass(x: number) {
      const high = (x - r * a - g * a - b) * h
      const band = g * high + a
      a = g * high + band
      low = g * band + b
      b = g * band + low
      return low
    },
  }
}
type Filter = ReturnType<typeof createFilter>

// `seconds` is how long the note itself rings, until it is 60 dB quieter
export function createModes(rate: number) {
  const COUNT = 60
  const [g, r, h, a, b, gain] = Array.from({ length: 6 }, () => new Float64Array(COUNT))
  let count = COUNT // the highest ones end first
  let [was, at] = ['', NaN]

  // how much further apart than the last two each partial is
  const stretch = (structure: number) => {
    if (structure < 0.25) return (structure - 0.25) * 0.25
    if (structure < 0.3) return 0
    if (structure < 0.9) return 0.01 * 10 ** (((structure - 0.3) / 0.6) * 2.005) - 0.01
    return 1.5 - Math.cos(Math.min(1, (structure - 0.9) / 0.1) ** 2 * Math.PI) / 2
  }
  const tune = (f: number, structure: number, light: number, seconds: number) => {
    let stiffness = stretch(structure)
    let factor = 1
    let q = (seconds * rate) / 2.2
    const brightness = light * light * (1 - 0.2 * (1 - structure) ** 8)
    let loss = brightness * (2 - brightness) * 0.85 + 0.15
    const less = structure * (2 - structure) * 0.1
    for (let i = 0; i < count; i++) {
      const partial = f * (i + 1) * factor
      if (partial >= 0.49) {
        gain[i] = a[i] = b[i] = 0
        g[i] = 0
      } else {
        g[i] = Math.tan(Math.PI * partial)
        r[i] = 1 / (1 + partial * q)
        h[i] = 1 / (1 + r[i] * g[i] + g[i] * g[i])
      }
      factor += stiffness
      stiffness *= stiffness < 0 ? 0.93 : 0.98 // so that they don't go below 0, and more of them can be heard
      loss += less * (1 - loss)
      q *= loss
    }
  }

  return {
    set(f: number, structure: number, brightness: number, seconds: number, position: number) {
      const now = [f, structure, brightness, seconds].join()
      if (now !== was || position !== at) {
        // where it is struck: the even ones are upside down, as between the two outputs of Rings
        for (let i = 0; i < count; i++) gain[i] = (i % 2 ? -0.5 : 0.5) * (1 + Math.cos(2 * Math.PI * position * i))
        at = position
      }
      if (now !== was) tune(f, structure, brightness, seconds)
      was = now
    },
    add(input: Float64Array, output: Float64Array, length: number, isStruck: boolean) {
      for (let i = 0; i < count; i++) {
        if (!g[i]) continue
        const [gi, ri, hi, level] = [g[i], r[i], h[i], gain[i]]
        let [x, y] = [a[i], b[i]]
        for (let j = 0; j < length; j++) {
          const high = (0.125 * input[j] - ri * x - gi * x - y) * hi
          const band = gi * high + x
          x = gi * high + band
          y += 2 * gi * band
          output[j] += level * band
        }
        a[i] = x
        b[i] = y
      }
      if (!isStruck) while (count && Math.abs(a[count - 1]) + Math.abs(b[count - 1]) < 1e-7) count--
    },
  }
}

export function createString(rate: number, filter: Filter) {
  const size = 2 ** Math.ceil(Math.log2(rate / 11))
  const line = new Float32Array(size)
  const total = new Float64Array(size) // of all until then, for averages
  let added = 0
  const last = size - 1
  const KICK = 0.04 // how much a sitar buzzes
  let now = 0
  // what moves smoothly from one block to the next: the delay, where it is plucked, how much it buzzes, the length of a
  // cycle, and the losses
  const from = [NaN, 0, 0, 0, 0, 0]
  const by = [0, 0, 0, 0, 0, 0]
  let [loud, most, touch] = [0, 0, 0] // how far it swings, and did before, and how hard it touches the bridge
  let [level, limit] = [0, 0] // how loud a sitar is, and may be
  let [x1, x2] = [0, 0]
  const STAGES = 4
  const stages = new Float64Array(STAGES + 1) // the last sample into each of them, and out of the last one

  const read = (delay: number) => {
    const whole = Math.floor(delay)
    const f = delay - whole
    const at = now - whole
    const [y0, y1, y2, y3] = [line[(at + 1) & last], line[at & last], line[(at - 1) & last], line[(at - 2) & last]]
    const c = (y2 - y0) * 0.5
    const v = y1 - y2
    const w = c + v
    const d = w + v + (y3 - y1) * 0.5
    return ((d * f - w - d) * f + c) * f + y1
  }

  // the average from `wide` before a delay until as much after it
  const around = (delay: number, wide: number) => {
    const [from, to] = [Math.min(last - 1, Math.round(delay + wide)), Math.max(1, Math.round(delay - wide))]
    return (total[(now - to) & last] - total[(now - from - 1) & last]) / (from - to + 1)
  }

  return function add(
    input: Float64Array,
    output: Float64Array,
    length: number,
    [f, buzz, brightness, damping, position, stiff]: number[],
    sum?: Float64Array, // gets what it adds to the output
  ) {
    const delay = Math.min(size - 4, Math.max(4, 1 / f))
    const seconds = 0.07 * 2 ** (8 * damping * (2 - damping))
    const cutoff = Math.min(24 + 48 * damping * damping + 24 * brightness * brightness, 96)
    const edge = Math.min(0.497, f * 2 ** (cutoff / 12))
    filter.tune(edge, 0.5)
    // What the filters delay the note by, in cycles. Rings only estimates this, and gets out of tune: high notes by a
    // quarter of a semitone.
    const late = f + Math.atan(Math.tan(Math.PI * f) / Math.tan(Math.PI * edge)) / Math.PI
    // A stiff string is faster for its high partials, which makes them sharp. So are these stages: `slow` is how many samples
    // they delay the low ones by, at least 1.
    const isLong = stiff !== undefined && delay > 8 * STAGES
    let slow = 1
    if (isLong && stiff) for (let i = 0; i < 12; i++) slow = Math.cbrt((0.152 * stiff * delay ** 3) / STAGES + slow)
    const pass = (1 - slow) / (1 + slow)
    const staged = isLong ? (STAGES * Math.atan(slow * Math.tan(Math.PI * f))) / (Math.PI * f) : 0
    const to = [
      Math.max(3, delay * (1 - late) - staged),
      0.5 - 0.9 * Math.abs(position - 0.5), // not all the way to the end, where it would hardly sound
      buzz,
      delay,
      10 ** ((-3 * delay) / (seconds * rate)),
      Math.min(1, brightness) ** 2,
    ]
    const isNew = isNaN(from[0])
    for (let i = 0; i < to.length; i++) {
      if (isNew) from[i] = to[i]
      by[i] = (to[i] - from[i]) / length
    }

    let [time, pluck, buzzing, cycle, loss, light] = from
    const [time1, pluck1, buzzing1, cycle1, loss1, light1] = by
    for (let j = 0; j < length; j++) {
      time += time1
      pluck += pluck1
      buzzing += buzzing1
      cycle += cycle1
      loss += loss1
      light += light1
      let s = read(time)
      if (buzzing > 0.001) {
        // The string of a sitar lies on a wide, curved bridge, and touches it at the end of each swing. That gives it a
        // small kick without the note itself in it, so the highs grow after the pluck, and last as long as the note.
        const swing = around(time, cycle / 12) - around(time, cycle / 2)
        loud = Math.max(Math.abs(swing), loud * (1 - 0.05 / cycle))
        most = Math.max(loud, most)
        const calm = loud / (most + 1e-9) // from 1 to 0
        const edge = 0.8 + 0.15 * calm // it touches for longer as it gets softer, which is less bright
        const now = Math.max(0, swing - edge * loud) / (1 - edge)
        // never louder than a string that only fades, or it would keep itself going
        level = Math.max(Math.abs(s), level * (1 - 0.3 / cycle))
        if (Math.abs(input[j]) > 1e-4) limit = Math.max(limit, level)
        limit *= loss ** (1 / cycle)
        s += (now - touch) * cycle * KICK * buzzing * Math.sqrt(calm) * Math.max(0, 1 - level / (limit + 1e-9))
        touch = now
      }

      if (isLong)
        for (let i = 0; i < STAGES; i++) {
          const next = stages[i] + pass * (s - stages[i + 1])
          stages[i] = s
          s = next
        }
      stages[STAGES] = s
      s += input[j]
      const y = loss * ((1 + light) * 0.5 * x1 + (1 - light) * 0.25 * (s + x2))
      x2 = x1
      x1 = s
      s = filter.lowpass(y)
      line[now & last] = s
      total[now & last] = added += s
      now++
      const back = cycle * pluck
      const i = Math.floor(back)
      const [p, q] = [line[(now - i) & last], line[(now - i - 1) & last]]
      const heard = s - (p + (q - p) * (back - i))
      output[j] += heard
      if (sum) sum[j] = heard
    }
    for (let i = 0; i < to.length; i++) from[i] = to[i]
  }
}

// What `string` is made of. The structure goes evenly from one to the next: a sitar, a steel string that is picked, a nylon
// one that is plucked with a finger, a felt piano, a grand piano, and a 12-string. The levels of the steel ones and of the
// pianos are from comparing them with recordings.
export function mixStrings(structure: number) {
  const KINDS = {
    buzz: [1, 0, 0, 0, 0, 0], // of the bridge
    hammer: [0, 0, 0, 1, 1, 0], // instead of a pluck
    pick: [0, 0.95, 0, 0, 0, 0.95], // instead of a finger. What is left of that is the scrape of the pick.
    hard: [1, 1.5, -1.3, 0, 1.3, 1.5], // how bright the pluck or the hammer is, in octaves
    place: [1.8, 1.2, 0.6, 1.4, 1.4, 1.2], // from closer to the middle, below 1, to closer to the end
    tone: [1, 1.35, 0.7, 1.05, 1.5, 1.2], // how long its highs ring
    ring: [1.1, 1, 0.92, 1.08, 1.08, 1], // and all of it
    pair: [0.35, 0, 0.2, 0.9, 0.9, 0.8], // levels: a second string, one an octave higher, and the body
    octave: [0.25, 0, 0, 0, 0, 0.5],
    body: [0.5, 0.8, 1.3, 1.2, 1.2, 0.9],
    apart: [1.5, 1.5, 1.5, 2.8, 1.8, 4], // cents between them
    stiff: [0, 0, 0, 0.5, 0.5, 0], // how sharp its high partials are, and 1 is as on a real piano
    later: [0, 0, 0, 0, 0, 8], // ms, until the pick gets to the others
    swell: [0, 0, 0, 4, 4, 0], // ms, until the wood of a piano moves as much as the strings
    loud: [0, 1, 3, 2, 2, -3], // dB, so that all are about as loud
  }
  const last = KINDS.buzz.length - 1
  const place = last * Math.min(1, Math.max(0, structure))
  const i = Math.min(last - 1, Math.floor(place))
  const mix = {} as Record<keyof typeof KINDS, number>
  for (const name in KINDS) {
    const [from, to] = KINDS[name as keyof typeof KINDS].slice(i)
    mix[name as keyof typeof KINDS] = from + (to - from) * (place - i)
  }
  const { place: closer, ...others } = mix
  return {
    ...others,
    // where a position is on this kind of string. The middle stays the middle.
    placed: (position: number) => {
      const end = 0.5 * (2 * Math.min(position, 1 - position)) ** closer
      return position < 0.5 ? end : 1 - end
    },
  }
}

// The wood that a string is on: a few wide resonances that stay where they are, so that each note sounds a bit different
export function createBody(rate: number) {
  const WOOD = [
    [98, 9, 0.7], // Hz, how narrow, level
    [196, 11, 1],
    [271, 10, 0.6],
    [418, 9, 0.8],
    [587, 8, 0.6],
    [930, 6, 0.5],
    [1480, 5, 0.5],
    [2600, 3, 0.4],
  ]
  const parts = WOOD.map(([hz, q, level]) => {
    const g = Math.tan((Math.PI * hz) / rate)
    return { g, r: 1 / q, h: 1 / (1 + g / q + g * g), level, a: 0, b: 0 }
  })
  return (x: number) => {
    let sum = 0
    for (const p of parts) {
      const high = (x - (p.r + p.g) * p.a - p.b) * p.h
      const band = p.g * high + p.a
      p.a = p.g * high + band
      p.b += 2 * p.g * band
      sum += p.level * p.r * band
    }
    return sum
  }
}

// how far each of the eight strings is from the note, in semitones
export function tuneStrings(structure: number) {
  const NOTES = [-24, -12, -7.01955, 0, 7.01955, 12, 19.01955, 24, 24]
  const strings = [0]
  for (let x = structure; strings.length < 5; x += (1 - x) * 0.2) {
    const i = Math.min(7, Math.floor(x * 7))
    const f = x * 7 - i
    const near = f < 0.5 ? 0.5 * (2 * f) ** 16 : 1 - 0.5 * (2 - 2 * f) ** 16 // mostly on one of the notes
    strings.push(NOTES[i] + (NOTES[i + 1] - NOTES[i]) * near)
  }
  return [...strings, strings[0] + 0.013, strings[1] + 0.011, strings[2] + 0.007]
}

export function createResonator(
  rate: number,
  start: number,
  model: Model,
  parts: {
    createFilter: typeof createFilter
    createModes: typeof createModes
    createString: typeof createString
    tuneStrings: typeof tuneStrings
    mixStrings: typeof mixStrings
    createBody: typeof createBody
  },
) {
  const BLOCK = 32
  const LOUDNESS = 0.6 // about that of the synths of Strudel
  const HAMMER = 0.25 // as loud as a pluck
  const KNOCK = 1.6 // of the hammer on the wood
  const CLACK = 1.3 // of those
  const PICK = 0.8 // as loud as a finger
  const DEEP = 1 - Math.exp((-2 * Math.PI * 250) / rate)
  const isModal = model === 'modal'
  const modes = parts.createModes(isModal ? rate : 1)
  const strings = Array.from({ length: isModal ? 0 : model === 'string' ? 3 : 8 }, () =>
    parts.createString(rate, parts.createFilter()),
  )
  const SPEEDS = [0.5, 0.4, 0.35, 0.23, 0.211, 0.2, 0.171, 0.171] // Hz, at which the strings that ring along move
  const burst = parts.createFilter()
  const [input, along, thump, output] = Array.from({ length: 4 }, () => new Float64Array(BLOCK))
  const body = parts.createBody(rate)
  const heard = strings.map(() => new Float64Array(BLOCK))
  const SMOOTH = 1 - Math.exp(-1 / (0.01 * rate))
  const levels = [NaN, 0, 0, 0] // of the second string, the octave, the body, and all of it
  let level = 1
  let loudest = 0.5 // lately, for the limiter
  let time = -1 // samples since it was struck, or -1
  let quiet = 0 // samples
  let isOver = false

  // the burst: a click, or noise that lasts for a part of a cycle and is repeated, for where it is plucked
  let [click, repeat] = [0, 0]
  let noise = new Float64Array(0)
  let rumble = 0
  let box = 0 // how much of a toy piano it is: thin rods in a wooden box, hit by hammers of plastic
  let [hammer, hit] = [0, 1] // how much of a soft hammer there is instead, and how many samples it touches the string
  let [pick, release] = [0, 1] // the same for a pick
  let later = 0 // samples, until the other strings are plucked
  let swell = 0 // samples
  const plucks = new Float64Array(2 ** Math.ceil(Math.log2(0.01 * rate + BLOCK)))
  let [dcIn, dcOut] = [0, 0]
  const echo = new Float64Array(256)
  let wait = 1
  const strike = (f: number, structure: number, brightness: number, position: number) => {
    const kind = model === 'string' ? parts.mixStrings(structure) : null
    if (kind) position = kind.placed(position)
    const cutoff = Math.min(0.499, f * 2 ** (8 * (brightness * (2 - brightness) - 0.5) + (kind?.hard ?? 0)))
    burst.tune(isModal ? cutoff : cutoff * 8, isModal ? 1.5 : 1)
    const force = (isModal ? 0.175 : 1) * (1 + 7 * (1 - brightness) ** 3) // or dark notes are hard to hear
    if (isModal) {
      click = (force * 2 ** (2 * cutoff * cutoff)) / cutoff
      const x = Math.max(0, (structure - 0.88) / 0.12)
      box = x * x * (3 - 2 * x)
      return
    }
    wait = (position * 0.9 + 0.05) / f
    // always as strong, since that of a high note is only a few samples long, and could be almost silent
    noise = new Float64Array(Math.max(1, Math.floor(wait))).map(() => 2 * Math.random() - 1)
    const strength = Math.sqrt(noise.reduce((sum, x) => sum + x * x, 0) / noise.length)
    noise = noise.map((x) => (0.577 * force * x) / (strength || 1))
    while (wait >= 255) wait /= 2
    repeat = (1 - position) * 0.8
    if (!kind) return
    hammer = kind.hammer
    pick = kind.pick
    release = (0.08 / f) * 2 ** (3 * (0.5 - brightness))
    later = Math.round((kind.later / 1000) * rate)
    swell = (kind.swell / 1000) * rate
    hit = 0.0003 * rate * (220 / (f * rate)) ** 0.4 * 2 ** (2 * (0.5 - brightness) - kind.hard) // shorter for high notes
    noise = noise.map((x) => x * (220 / (f * rate)) ** 0.25) // the ear hears low notes less
  }
  const excite = (length: number) => {
    for (let i = 0; i < length; i++) {
      let x = click
      click = 0
      if (!isModal) {
        x = noise[time + i] ?? 0
        const whole = Math.floor(wait)
        const [p, q] = [echo[(time + i - whole) & 255], echo[(time + i - whole - 1) & 255]]
        x += repeat * (p + (q - p) * (wait - whole))
        echo[(time + i) & 255] = x
      }
      x = burst.lowpass(x) * Math.sqrt(1 - hammer - pick)
      // the string slips off a pick at once, which has all of its partials, each softer than the one below
      if (pick) x += pick * PICK * Math.exp(-(time + i) / release)
      if (hammer) {
        // felt gives in, so it pushes the string softly, and leaves it slowly
        const t = (time + i) / hit
        x += hammer * HAMMER * t * Math.exp(1 - t)
        rumble += (2 * Math.random() - 1 - rumble) * DEEP
        thump[i] = hammer * KNOCK * rumble * Math.exp(-(time + i) / (0.02 * rate))
      }
      if (box) thump[i] = box * CLACK * (2 * Math.random() - 1) * Math.exp(-(time + i) / (0.004 * rate))
      if (!isModal) {
        dcOut = dcOut * (1 - 10 / rate) + x - dcIn
        dcIn = x
        x = dcOut
      }
      input[i] = x
      plucks[(time + i) & (plucks.length - 1)] = x
    }
  }

  return function play(
    this: { port?: { postMessage(message: unknown): void } } | void,
    _: Float32Array[],
    [out]: Float32Array[],
    params: ResonatorParams,
    frame: number,
  ) {
    const between = (x: number) => Math.min(1, Math.max(0, x || 0))
    const [structure, brightness, damping, position] = [
      params.structure,
      params.brightness,
      params.damping,
      params.position,
    ].map((x) => 0.9995 * between(x))
    const step = (between(params.level) - level) / out.length
    out.fill(0)
    if (isOver) return
    let i = time < 0 ? Math.max(0, Math.ceil(start - frame)) : 0
    let peak = 0
    while (i < out.length) {
      const length = Math.min(BLOCK, out.length - i)
      const at = (values: Values) => values[values.length > 1 ? i : 0]
      const hz = at(params.frequency) * 2 ** ((at(params.detune) + at(params.glide)) / 1200)
      const f = Math.min(0.45, Math.max(8 / rate, hz / rate || 0))
      if (time < 0) {
        strike(f, structure, brightness, position)
        time = 0
      }
      excite(length)
      output.fill(0)
      if (isModal) {
        modes.set(f, structure, brightness, 0.07 * 2 ** (8 * damping * (2 - damping)), position)
        modes.add(input, output, length, time < rate / 10)
        if (box)
          for (let j = 0; j < length; j++) output[j] += 2 * body(thump[j] + 0.3 * box * output[j]) + 0.1 * thump[j]
      } else if (model === 'string') {
        const { buzz, placed, tone, ring, pair, octave, body: wood, apart, loud, stiff } = parts.mixStrings(structure)
        const sharp = stiff * 1e-4 * (1 + ((f * rate) / 150) ** 1.5) // from the same recordings
        heard.forEach((x) => x.fill(0))
        const light = tone * (1 - (1 - brightness) ** 2.5) // that of a single string in Rings is dull for most of the way
        // the first ends sooner than the second, so that a note first fades fast, and then slowly
        const [first, second] = [0.95 - 0.12 * pair, 0.95].map((most) => Math.min(0.95, most * ring * damping))
        strings[0](input, heard[0], length, [f, buzz, light, first, placed(position), sharp])
        // the high strings of a 12-string have a second one at the same pitch, and none an octave higher
        const high = pick * Math.min(1, Math.max(0, 3 * Math.log2((f * rate) / 196)))
        const to = [pair, octave * (1 - high), wood, 10 ** (loud / 20)]
        if (isNaN(levels[0])) to.forEach((x, n) => (levels[n] = x))
        for (let j = 0; j < length; j++) along[j] = plucks[(time + j - later) & (plucks.length - 1)]
        const others = [f * 2 ** (apart / 1200), Math.min(0.45, 2 * f * 2 ** (-apart / 1200))]
        others.forEach((own, n) => {
          // it stays silent until the next note when it comes in later, which is worth the CPU of all the others
          if (Math.max(to[n], levels[n]) < 0.001) return
          strings[n + 1](along, heard[n + 1], length, [own, buzz, light, second, placed(position), sharp])
        })
        for (let j = 0; j < length; j++) {
          for (let n = 0; n < to.length; n++) levels[n] += (to[n] - levels[n]) * SMOOTH
          const x = heard[0][j] + levels[0] * heard[1][j] + levels[1] * heard[2][j]
          output[j] = levels[3] * (x + levels[2] * (2 * body(x + thump[j]) - 0.4 * x))
          if (time < 8 * swell) output[j] *= 1 - Math.exp(-(time + j + 1) / swell)
        }
      } else {
        const light = 1 - (1 - brightness) ** 4
        const long = 0.4 + 0.55 * damping
        parts.tuneStrings(structure).forEach((note, n) => {
          const own = f * 2 ** (note / 12)
          if (!n) return void strings[0](input, output, length, [own, 0, brightness, 0.95 * damping, position], along)
          if (n === 1) for (let j = 0; j < length; j++) along[j] *= 0.2 / 8
          const moved = 0.5 + 0.5 * Math.cos((2 * Math.PI * SPEEDS[n] * time) / rate)
          const plucked = position + moved * (0.5 - Math.abs(0.5 - position)) * 0.9
          strings[n](along, output, length, [own, 0, light, long + (n / 8) * damping * (0.95 - long), plucked])
        })
      }
      for (let j = 0; j < length; j++) {
        level += step
        // the limiter of Rings: some settings are 20 dB louder than others
        const now = Math.abs(output[j])
        loudest += (now > loudest ? 0.05 : 0.00002) * (now - loudest)
        const x = (0.8 * output[j]) / Math.max(1, loudest)
        const y = (LOUDNESS * level * x * (27 + x * x)) / (27 + 9 * x * x)
        peak = Math.max(peak, Math.abs(y))
        out[i + j] = y
      }
      time += length
      i += length
    }
    quiet = time < 0 || peak > 4e-5 ? 0 : quiet + out.length
    if (quiet > 0.1 * rate) {
      isOver = true
      this?.port?.postMessage('over')
    }
  }
}

const param = (name: string, defaultValue: number, minValue = 0, maxValue = 1, each = false) => ({
  name,
  defaultValue,
  minValue,
  maxValue,
  each,
})
export const resonator = defineWorklet(
  'resonator',
  [
    param('frequency', 440, -100000, 100000, true),
    param('detune', 0, -100000, 100000, true),
    param('glide', 0, -100000, 100000, true),
    param('structure', 0.5),
    param('brightness', 0.5),
    param('damping', 0.5),
    param('position', 0.3),
    param('level', 1),
  ],
  { createFilter, createModes, createString, tuneStrings, mixStrings, createBody, createResonator },
  `createResonator(sampleRate, options.start * sampleRate, options.model, { createFilter, createModes, createString, tuneStrings, mixStrings, createBody })`,
)
