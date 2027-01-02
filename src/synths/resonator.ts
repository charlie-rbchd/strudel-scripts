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

// From stmlib: glows at `f`, a fraction of the sample rate
export function createFilter() {
  let [g, r, h] = [0, 1, 1]
  const held = new Float64Array(4) // what each half holds, and then what each gave last
  return {
    tune(f: number, q: number) {
      const before = g
      g = Math.tan(Math.PI * Math.min(0.497, f))
      r = 1 / q
      h = 1 / (1 + r * g + g * g)
      // What is still on its way into a half gets less too. Otherwise a string with a pitch that moves fast gets louder by
      // itself, without end.
      if (g < before) for (let i = 0; i < 2; i++) held[i] = held[i + 2] + (g / before) * (held[i] - held[i + 2])
    },
    lowpass(x: number) {
      const a = held[0]
      const b = held[1]
      const high = (x - r * a - g * a - b) * h
      const band = g * high + a
      const low = g * band + b
      held[0] = g * high + band
      held[1] = g * band + low
      held[2] = band
      held[3] = low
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
  const last = size - 1
  const KICK = 0.04 // how much a slack string buzzes
  let now = 0
  // what moves smoothly from one block to the next: the delay, where it is plucked, how much it buzzes, the length of a
  // cycle, and the losses
  const from = [NaN, 0, 0, 0, 0, 0]
  const by = [0, 0, 0, 0, 0, 0]
  // the sum for `total`, the last samples, how far it swings, and did before, how hard it touches the bridge, and how loud
  // a slack string is, and may be
  const state = { added: 0, x1: 0, x2: 0, loud: 0, most: 0, touch: 0, level: 0, limit: 0 }

  // Two filters that delay each partial by another time, as the one of Rings for stiff strings. That one makes nearly all of
  // them flat, by up to three semitones, so the note is hard to hear. These pull in opposite ways: the partials are as
  // uneven, but around where they belong.
  const PARTS = [0.17, 0.22] // of a cycle
  const passes = PARTS.map(() => new Float32Array(0))
  let lengths = [0, 0] // samples

  const read = (delay: number) => {
    const whole = Math.floor(delay)
    const f = delay - whole
    const at = now - whole
    const y0 = line[(at + 1) & last]
    const y1 = line[at & last]
    const y2 = line[(at - 1) & last]
    const y3 = line[(at - 2) & last]
    const c = (y2 - y0) * 0.5
    const v = y1 - y2
    const w = c + v
    const d = w + v + (y3 - y1) * 0.5
    return ((d * f - w - d) * f + c) * f + y1
  }

  // the average from `wide` before a delay until as much after it
  const around = (delay: number, wide: number) => {
    const from = Math.min(last - 1, Math.round(delay + wide))
    const to = Math.max(1, Math.round(delay - wide))
    return (total[(now - to) & last] - total[(now - from - 1) & last]) / (from - to + 1)
  }

  return function add(
    input: Float64Array,
    output: Float64Array,
    length: number,
    [f, buzz, brightness, damping, position, clang = 0]: number[],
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
    const amounts = [clang, -clang]
    const wanted = PARTS.map((part) => (clang ? Math.max(1, Math.round(part * delay)) : 0))
    // they stay as long as they are while the pitch moves a bit, as a change can be heard
    const isOther = wanted.some((length, i) => Math.abs(length - lengths[i]) > 0.15 * length || !length !== !lengths[i])
    if (isOther) lengths = wanted
    const passed = lengths.reduce((sum, length, i) => {
      const least = (1 + amounts[i]) / (1 - amounts[i])
      return sum + (length && Math.atan(least * Math.tan(Math.PI * f * length)) / (Math.PI * f))
    }, 0)
    const to = [
      Math.max(3, delay * (1 - late) - passed),
      0.5 - 0.9 * Math.abs(position - 0.5), // not all the way to the end, where it would hardly sound
      buzz,
      delay,
      10 ** ((-3 * delay) / (seconds * rate)),
      Math.min(1, brightness) ** 2,
    ]
    const isNew = isNaN(from[0])
    if (isOther && !isNew) from[0] = to[0]
    if (isOther && clang) {
      // what would be in them, had they been there all along
      passes.forEach((pass, n) => {
        if (!pass.length) passes[n] = new Float32Array(size)
        for (let i = 1; i <= lengths[n]; i++) passes[n][(now - i) & last] = read(to[0] + i + (n ? lengths[0] : 0))
      })
    }
    for (let i = 0; i < to.length; i++) {
      if (isNew) from[i] = to[i]
      by[i] = (to[i] - from[i]) / length
    }

    let [time, pluck, buzzing, cycle, loss, light] = from
    let { added, x1, x2, loud, most, touch, level, limit } = state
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
        // It lies on its bridge, as on a sitar, and touches it at the end of each swing. That gives it a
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

      if (lengths[0])
        for (let i = 0; i < 2; i++) {
          const old = passes[i][(now - lengths[i]) & last]
          const back = s + amounts[i] * old
          passes[i][now & last] = back
          s = old - amounts[i] * back
        }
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
      const p = line[(now - i) & last]
      const q = line[(now - i - 1) & last]
      const heard = s - (p + (q - p) * (back - i))
      output[j] += heard
      if (sum) sum[j] = heard
    }
    for (let i = 0; i < to.length; i++) from[i] = to[i]
    Object.assign(state, { added, x1, x2, loud, most, touch, level, limit })
  }
}

// What a string is like. At 0 it is slack: it starts too high, as the pluck pulls it, and buzzes. In the middle it is a plain
// string, and from there it gets tighter, and its partials clang.
export function tightenString(structure: number) {
  const slack = Math.max(0, 1 - 2 * structure)
  const tight = Math.max(0, 2 * structure - 1)
  return { sag: 4 * slack ** 2, buzz: slack, clang: 0.5 * tight } // sag is in semitones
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

// What suits each model, unless the code sets it
export const STRUCTURE: Record<Model, number> = { modal: 0.78, string: 0.5, sympathetic: 0.4 } // a bar, a plain string, and fifths
export const POSITION: Record<Model, number> = { modal: 0.3, string: 0.2, sympathetic: 0.3 }

export interface BodyParts {
  createFilter: typeof createFilter
  createModes: typeof createModes
  createString: typeof createString
  tuneStrings: typeof tuneStrings
  tightenString: typeof tightenString
}
export interface BodySettings {
  structure: number // these go from 0 to 1
  brightness: number
  damping: number
  position: number
}
// What rings, once something strikes it: a note of the synths, or a track with `glow`
export function createBody(rate: number, model: Model, parts: BodyParts) {
  const isModal = model === 'modal'
  const modes = parts.createModes(isModal ? rate : 1)
  const strings = Array.from({ length: isModal ? 0 : model === 'string' ? 1 : 8 }, () =>
    parts.createString(rate, parts.createFilter()),
  )
  const SPEEDS = [0.5, 0.4, 0.35, 0.23, 0.211, 0.2, 0.171, 0.171] // Hz, at which the strings that ring along move
  const DRIFT = 0.3 // the same for a string on its own
  const burst = parts.createFilter()
  let along = new Float64Array(0)
  let time = 0 // samples
  return {
    // Makes what strikes it softer or harder. `force` makes up for that, or dark notes are hard to hear.
    soften(f: number, brightness: number) {
      const cutoff = Math.min(0.499, f * 2 ** (8 * (brightness * (2 - brightness) - 0.5)))
      burst.tune(isModal ? cutoff : cutoff * 8, isModal ? 1.5 : 1)
      return { cutoff, force: 1 + 7 * (1 - brightness) ** 3 }
    },
    burst: burst.lowpass,
    // Adds to the output. `pull` is how far a slack string is pulled from its pitch, from 0 to 1. With `isStruck`, all of its
    // partials stay, as it can be struck again.
    ring(
      input: Float64Array,
      output: Float64Array,
      length: number,
      f: number,
      { structure, brightness, damping, position }: BodySettings,
      pull: number,
      isStruck: boolean,
    ) {
      if (isModal) {
        modes.set(f, structure, brightness, 0.07 * 2 ** (8 * damping * (2 - damping)), position)
        modes.add(input, output, length, isStruck)
      } else if (model === 'string') {
        const { sag, buzz, clang } = parts.tightenString(structure)
        const rattle = buzz * Math.min(1, Math.sqrt(300 / (f * rate))) // or high notes are much louder
        const own = Math.min(0.45, f * 2 ** ((sag * pull) / 12))
        const light = 1 - (1 - brightness) ** 2.5 // that of a single string in Rings is dull for most of the way
        // where it is heard moves slowly, so that a long note doesn't stand still
        const moved = position + 0.3 * (0.5 - position) * (0.5 - 0.5 * Math.cos((2 * Math.PI * DRIFT * time) / rate))
        strings[0](input, output, length, [own, rattle, light, 0.95 * damping, moved, clang])
      } else {
        if (along.length < length) along = new Float64Array(length)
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
      time += length
    },
  }
}

// The limiter of Rings: some settings are 20 dB louder than others
export function createLeveler() {
  const LOUDNESS = 0.6 // about that of the synths of Strudel
  let loudest = 0.5 // lately
  return (sample: number) => {
    const now = Math.abs(sample)
    loudest += (now > loudest ? 0.05 : 0.00002) * (now - loudest)
    const x = (0.8 * sample) / Math.max(1, loudest)
    return (LOUDNESS * x * (27 + x * x)) / (27 + 9 * x * x)
  }
}

export function createResonator(
  rate: number,
  start: number,
  model: Model,
  parts: BodyParts & { createBody: typeof createBody; createLeveler: typeof createLeveler },
) {
  const BLOCK = 32
  const PICK = 0.8 // of the burst of a string is a clean pluck, and the rest noise
  const isModal = model === 'modal'
  const body = parts.createBody(rate, model, parts)
  const limit = parts.createLeveler()
  const SAG = 0.09 * rate // samples, for a slack string to get to its pitch
  const [input, output] = Array.from({ length: 2 }, () => new Float64Array(BLOCK))
  let level = 1
  let time = -1 // samples since it was struck, or -1
  let quiet = 0 // samples
  let isOver = false

  // the burst: a click, or noise that lasts for a part of a cycle and is repeated, for where it is plucked
  let [click, repeat] = [0, 0]
  let noise = new Float64Array(0)
  let [pick, release] = [0, 1] // how much of a clean pluck there is instead of noise, and how many samples it takes
  let [dcIn, dcOut] = [0, 0]
  const echo = new Float64Array(256)
  let wait = 1
  const strike = (f: number, brightness: number, position: number) => {
    const { cutoff, force } = body.soften(f, brightness)
    if (isModal) {
      click = (0.175 * force * 2 ** (2 * cutoff * cutoff)) / cutoff
      return
    }
    wait = (position * 0.9 + 0.05) / f
    // always as strong, since that of a high note is only a few samples long, and could be almost silent
    noise = new Float64Array(Math.max(1, Math.floor(wait))).map(() => 2 * Math.random() - 1)
    const strength = Math.sqrt(noise.reduce((sum, x) => sum + x * x, 0) / noise.length)
    noise = noise.map((x) => (0.577 * force * x) / (strength || 1))
    while (wait >= 255) wait /= 2
    repeat = (1 - position) * 0.8
    if (model !== 'string') return
    pick = PICK
    release = (0.08 / f) * 2 ** (3 * (0.5 - brightness))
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
      x = body.burst(x) * Math.sqrt(1 - pick)
      // the string slips off a pick at once, which has all of its partials, each softer than the one below
      if (pick) x += pick * Math.exp(-(time + i) / release)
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
        strike(f, brightness, position)
        time = 0
      }
      excite(length)
      output.fill(0)
      const settings = { structure, brightness, damping, position }
      body.ring(input, output, length, f, settings, Math.exp(-time / SAG), time < rate / 10)
      for (let j = 0; j < length; j++) {
        level += step
        const y = level * limit(output[j])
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

export const resonator = defineWorklet(
  'resonator',
  {
    frequency: [440, -100000, 100000, 'each'],
    detune: [0, -100000, 100000, 'each'],
    glide: [0, -100000, 100000, 'each'],
    structure: [0.5, 0, 1],
    brightness: [0.5, 0, 1],
    damping: [0.5, 0, 1],
    position: [0.3, 0, 1],
    level: [1, 0, 1],
  },
  { createFilter, createModes, createString, tuneStrings, tightenString, createBody, createLeveler, createResonator },
  `createResonator(sampleRate, options.start * sampleRate, options.model, { createFilter, createModes, createString, tuneStrings, tightenString, createBody, createLeveler })`,
)
