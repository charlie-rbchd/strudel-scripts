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

export function createString(rate: number, isStiff: boolean, filter: Filter) {
  const size = 2 ** Math.ceil(Math.log2(rate / 11))
  const line = new Float32Array(size)
  const last = size - 1
  let now = 0
  // what moves smoothly from one block to the next: the delay, where it is plucked, how much it buzzes, the length of a
  // cycle, the losses, and how stiff it is
  const from = [NaN, 0, 0, 0, 0, 0, 0]
  const by = [0, 0, 0, 0, 0, 0, 0]
  const STAGES = isStiff ? 4 : 0
  const [ins, outs] = [new Float64Array(STAGES), new Float64Array(STAGES)]
  let [x1, x2] = [0, 0]
  let bridge = 0
  let [dcIn, dcOut] = [0, 0]
  const pole = 1 - 20 / rate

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

  return function add(
    input: Float64Array,
    output: Float64Array,
    length: number,
    [f, bend, brightness, damping, position]: number[], // bend is below 0 for a buzz, and above for a stiff string
    sum?: Float64Array, // gets what it adds to the output
  ) {
    const delay = Math.min(size - 4, Math.max(4, 1 / f))
    const seconds = 0.07 * 2 ** (8 * damping * (2 - damping))
    const cutoff = Math.min(24 + 48 * damping * damping + 24 * brightness * brightness, 84)
    const edge = Math.min(0.497, f * 2 ** (cutoff / 12))
    filter.tune(edge, 0.5)
    const buzz = Math.max(0, -bend)
    // What the filters delay the note by, in cycles. Rings only estimates this, and gets out of tune: high notes by a
    // quarter of a semitone, and stiff strings by more than a whole one.
    let late = f + Math.atan(Math.tan(Math.PI * f) / Math.tan(Math.PI * edge)) / Math.PI
    const u = 20 / (rate * 2 * Math.PI * f)
    late -= Math.atan2(buzz * u, 1 + (1 - buzz) * u * u) / (2 * Math.PI)
    // A stiff string delays its highs less, so that each partial is a bit further from the last, as in a piano. The one
    // of Rings shifts some up and others down, which sounds out of tune. Here, allpass filters do it, which delay what
    // is below their corner. The closer that is to the note, the stiffer.
    const corner = Math.tan(Math.PI * Math.min(0.25, f * 18 * (5.5 / 18) ** Math.max(0, bend)))
    late += (STAGES * Math.atan(Math.tan(Math.PI * f) / corner)) / Math.PI
    const to = [
      Math.max(3, delay * (1 - late)),
      0.5 - 0.9 * Math.abs(position - 0.5), // not all the way to the end, where it would hardly sound
      buzz,
      delay,
      10 ** ((-3 * delay) / (seconds * rate)),
      brightness * brightness,
      (corner - 1) / (corner + 1),
    ]
    const isNew = isNaN(from[0])
    for (let i = 0; i < to.length; i++) {
      if (isNew) from[i] = to[i]
      by[i] = (to[i] - from[i]) / length
    }

    for (let j = 0; j < length; j++) {
      for (let i = 0; i < from.length; i++) from[i] += by[i]
      const [time, pluck, buzzing, cycle, loss, light, stiff] = from
      let s: number
      if (isStiff) {
        s = read(Math.max(2, time * (1 - bridge * buzzing * buzzing * 0.01)))
        for (let i = 0; i < STAGES; i++) {
          const y = stiff * (s - outs[i]) + ins[i]
          ins[i] = s
          s = outs[i] = y
        }
        dcOut = dcOut * pole + s - dcIn
        dcIn = s
        s += buzzing * (dcOut - s)
        const over = Math.abs(s) - 0.025
        bridge = over > 0 ? 2 * over * (s > 0 ? 1 : -1.5) : 0
      } else s = read(time)

      s += input[j]
      const y = loss * ((1 + light) * 0.5 * x1 + (1 - light) * 0.25 * (s + x2))
      x2 = x1
      x1 = s
      s = filter.lowpass(y)
      line[now & last] = s
      now++
      const back = cycle * pluck
      const i = Math.floor(back)
      const [p, q] = [line[(now - i) & last], line[(now - i - 1) & last]]
      const heard = s - (p + (q - p) * (back - i))
      output[j] += heard
      if (sum) sum[j] = heard
    }
  }
}

// What `string` is made of. With the structure, it goes from a sitar, through one bare string, a pair of them on a wooden
// body, and a pair that is hit by a soft hammer, to a pair an octave apart.
export function mixStrings(structure: number) {
  // from 0 to 1 between two places
  const rise = (from: number, to: number) => {
    const x = Math.min(1, Math.max(0, (structure - from) / (to - from)))
    return x * x * (3 - 2 * x)
  }
  const [pair, octave] = [rise(0.25, 0.5), rise(0.75, 1)]
  const hammer = rise(0.5, 0.75) - octave
  return {
    bend: structure < 0.24 ? (structure - 0.24) / 0.24 : 0.25 * hammer, // below 0 for a buzz, and above for stiff
    hammer,
    pair: 0.7 * pair * (1 - 0.6 * octave), // levels
    octave: 0.6 * octave,
    body: pair * (1 - 0.3 * hammer - 0.6 * octave),
    apart: 1 + 5 * Math.max(0, structure - 0.25), // cents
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
  const HAMMER = 0.8 // as loud as a pluck
  const KNOCK = 2 // how much of the hammer goes right into the wood
  const isModal = model === 'modal'
  const modes = parts.createModes(isModal ? rate : 1)
  const strings = Array.from({ length: isModal ? 0 : model === 'string' ? 3 : 8 }, () =>
    parts.createString(rate, model === 'string', parts.createFilter()),
  )
  const SPEEDS = [0.5, 0.4, 0.35, 0.23, 0.211, 0.2, 0.171, 0.171] // Hz, at which the strings that ring along move
  const burst = parts.createFilter()
  const [input, along, output] = Array.from({ length: 3 }, () => new Float64Array(BLOCK))
  const body = parts.createBody(rate)
  const heard = strings.map(() => new Float64Array(BLOCK))
  const SMOOTH = 1 - Math.exp(-1 / (0.01 * rate))
  const levels = [NaN, 0, 0] // of the second string, the octave and the body
  let level = 1
  let loudest = 0.5 // lately, for the limiter
  let time = -1 // samples since it was struck, or -1
  let quiet = 0 // samples
  let isOver = false

  // the burst: a click, or noise that lasts for a part of a cycle and is repeated, for where it is plucked
  let [click, repeat] = [0, 0]
  let noise = new Float64Array(0)
  let [hammer, hit] = [0, 1] // how much of a soft hammer there is instead, and how many samples it touches the string
  let [dcIn, dcOut] = [0, 0]
  const echo = new Float64Array(256)
  let wait = 1
  const strike = (f: number, structure: number, brightness: number, position: number) => {
    const cutoff = Math.min(0.499, f * 2 ** (8 * (brightness * (2 - brightness) - 0.5)))
    burst.tune(isModal ? cutoff : cutoff * 8, isModal ? 1.5 : 1)
    const force = (isModal ? 0.175 : 1) * (1 + 7 * (1 - brightness) ** 3) // or dark notes are hard to hear
    if (isModal) return void (click = (force * 2 ** (2 * cutoff * cutoff)) / cutoff)
    wait = (position * 0.9 + 0.05) / f
    // always as strong, since that of a high note is only a few samples long, and could be almost silent
    noise = new Float64Array(Math.max(1, Math.floor(wait))).map(() => 2 * Math.random() - 1)
    const strength = Math.sqrt(noise.reduce((sum, x) => sum + x * x, 0) / noise.length)
    noise = noise.map((x) => (0.577 * force * x) / (strength || 1))
    while (wait >= 255) wait /= 2
    repeat = (1 - position) * 0.8
    if (model !== 'string') return
    hammer = parts.mixStrings(structure).hammer
    hit = 0.0016 * rate * (220 / (f * rate)) ** 0.4 * 2 ** (2 * (0.5 - brightness)) // shorter for high notes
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
      x = burst.lowpass(x)
      if (hammer) {
        const felt = time + i < hit ? 0.5 - 0.5 * Math.cos((2 * Math.PI * (time + i)) / hit) : 0
        x += hammer * (HAMMER * felt - 0.8 * x)
      }
      if (!isModal) {
        dcOut = dcOut * (1 - 10 / rate) + x - dcIn
        dcIn = x
        x = dcOut
      }
      input[i] = x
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
      } else if (model === 'string') {
        const { bend, pair, octave, body: wood, apart } = parts.mixStrings(structure)
        heard.forEach((x) => x.fill(0))
        const light = 1 - (1 - brightness) ** 2.5 // that of a single string in Rings is dull for most of the way
        // the first ends sooner than the second, so that a note first fades fast, and then slowly
        strings[0](input, heard[0], length, [f, bend, light, (0.95 - 0.12 * pair) * damping, position])
        const others = [f * 2 ** (apart / 1200), Math.min(0.45, 2 * f)]
        others.forEach((own, n) =>
          strings[n + 1](input, heard[n + 1], length, [own, Math.max(0, bend), light, 0.95 * damping, position]),
        )
        const to = [pair, octave, wood]
        if (isNaN(levels[0])) to.forEach((x, n) => (levels[n] = x))
        for (let j = 0; j < length; j++) {
          to.forEach((x, n) => (levels[n] += (x - levels[n]) * SMOOTH))
          const x = heard[0][j] + levels[0] * heard[1][j] + levels[1] * heard[2][j]
          output[j] = x + levels[2] * (2 * body(x + KNOCK * hammer * input[j]) - 0.4 * x)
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
