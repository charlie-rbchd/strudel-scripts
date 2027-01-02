import type { Param } from '../../src/shared/worklet'

// the controls of an effect, each at its default
export const defaultsOf = <Name extends string>(params: Record<Name, Param>) =>
  Object.fromEntries(Object.entries<Param>(params).map(([name, [otherwise]]) => [name, otherwise])) as Record<
    Name,
    number
  >

// A synthetic voice: a buzz at the pitch, through the resonances of a vowel. `midi` gives the note over time.
export const RATE = 48000
export function voice(
  seconds: number,
  midi: (t: number) => number,
  { noise = 0.002, formants = [700, 1200, 2600] } = {},
) {
  const out = new Float32Array(seconds * RATE)
  const state = formants.map(() => [0, 0])
  let phase = 0
  let seed = 1
  for (let i = 0; i < out.length; i++) {
    const hz = 440 * 2 ** ((midi(i / RATE) - 69) / 12)
    phase = (phase + hz / RATE) % 1
    // a smooth pulse without much above 8 kHz
    let x = Math.exp(-(((phase - 0.5) / Math.max(0.06, hz / 4000)) ** 2)) - 0.2
    seed = (seed * 16807) % 2147483647
    x += (seed / 2147483647 - 0.5) * noise * 10
    let sum = x * 0.1
    formants.forEach((f, k) => {
      const r = Math.exp((-Math.PI * (80 + 40 * k)) / RATE)
      const y = x * (1 - r) + 2 * r * Math.cos((2 * Math.PI * f) / RATE) * state[k][0] - r * r * state[k][1]
      state[k] = [y, state[k][0]]
      sum += y / (k + 1)
    })
    out[i] = sum * 0.5
  }
  return out
}

// The pitch over a stretch of a signal, as a MIDI note: by where a long autocorrelation peaks near a guess.
export function pitchOf(x: Float32Array, from: number, to: number, guess: number) {
  const [a, b] = [Math.round(from * RATE), Math.round(to * RATE)]
  const T = RATE / (440 * 2 ** ((guess - 69) / 12))
  const periods = Math.max(1, Math.floor((b - a) / 3 / T)) // over many periods, to be precise
  const at = (lag: number) => {
    let s = 0
    for (let i = a; i < b - lag; i++) s += x[i] * x[i + lag]
    return s / (b - lag - a)
  }
  let [lag, n] = [T, 1]
  for (; ; n = Math.min(periods, n * 2)) {
    const spread = Math.max(2, Math.ceil((T * (n === 1 ? 0.06 : 0.25)) / 1))
    const center = Math.round(lag * n)
    let best = center
    let most = -Infinity
    for (let l = center - spread; l <= center + spread; l++) {
      const v = at(l)
      if (v > most) [best, most] = [l, v]
    }
    const [p, q, r] = [at(best - 1), most, at(best + 1)]
    lag = (best + (0.5 * (p - r)) / (p - 2 * q + r)) / n
    if (n === periods) break
  }
  return 69 + 12 * Math.log2(RATE / lag / 440)
}

// How loud each harmonic of a note is: [height in semitones, dB]
type Envelope = [number, number][]
export function envelope(x: Float32Array, note: number): Envelope {
  const hz = 440 * 2 ** ((note - 69) / 12)
  const [from, length] = [0.4 * RATE, 0.4 * RATE]
  return Array.from({ length: Math.floor(6500 / hz) }, (_, k) => {
    let [re, im] = [0, 0]
    for (let i = 0; i < length; i++) {
      const v = x[from + i] * (1 - Math.cos((2 * Math.PI * i) / length))
      re += v * Math.cos((2 * Math.PI * hz * (k + 1) * i) / RATE)
      im += v * Math.sin((2 * Math.PI * hz * (k + 1) * i) / RATE)
    }
    return [note + 12 * Math.log2(k + 1), 20 * Math.log10(Math.hypot(re, im) / length)]
  })
}

// By how many semitones the first envelope has to move to look most like the second, whatever their levels
export function envelopeShift(a: Envelope, b: Envelope) {
  const at = (envelope: Envelope, height: number) => {
    const i = envelope.findIndex(([h]) => h >= height)
    if (i < 1) return NaN
    const [[h0, v0], [h1, v1]] = [envelope[i - 1], envelope[i]]
    return v0 + ((v1 - v0) * (height - h0)) / (h1 - h0)
  }
  let [best, least] = [0, Infinity]
  for (let shift = -16; shift <= 16; shift += 0.25) {
    const apart: number[] = []
    for (let h = 59; h < 105; h += 0.5) {
      const d = at(b, h) - at(a, h - shift)
      if (!isNaN(d)) apart.push(d)
    }
    if (apart.length < 40) continue
    const mean = apart.reduce((s, d) => s + d, 0) / apart.length
    const spread = apart.reduce((s, d) => s + (d - mean) ** 2, 0) / apart.length
    if (spread < least) [best, least] = [shift, spread]
  }
  return best
}
