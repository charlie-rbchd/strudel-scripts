import type { Controls } from '../shared/controls'
import { byMod, defineWorklet, type Mod } from '../shared/worklet'

// A stereo filter with two peaks on each side, after Make Noise's QPAS. How far they are from each other is a control of
// its own, and that makes vowels too: those are mostly two peaks.
//
// It runs in an audio worklet (see worklet.ts), so it can't use anything from outside the function.
const SETTINGS = {
  peaks: [0, 0, 1], // default, from, to
  peaksfreq: [800, 20, 20000], // Hz, halfway between the two
  peaksspread: [1, 0, 8], // octaves
  peakswidth: [0, 0, 1],
  peaksq: [0.5, 0, 1],
} as const
export type PeaksControl = keyof typeof SETTINGS
export const PEAKS_CONTROLS = Object.keys(SETTINGS) as PeaksControl[]
export const peaksDefault = (control: PeaksControl) => SETTINGS[control][0]
export const TYPES = ['bp', 'lp', 'hp', 'smile']
// the type is its place in TYPES. The other two are what is added for each sample (see modulate.ts).
export type PeaksParams = Record<PeaksControl | 'type', number> & { peaksfreqby?: Mod; peaksspreadby?: Mod }

export function createPeaks(rate: number) {
  const BLOCK = 32
  const CEILING = 0.9
  const [Q_FROM, Q_TO] = [0.8, 40]
  const [LEVEL, BAND_LEVEL] = [1.2, 1.4] // for them to be about as loud as the sound
  const SMOOTH = 1 - Math.exp(-BLOCK / (0.008 * rate))
  const FADE = 1 - Math.exp(-1 / (0.01 * rate))
  const LET_GO = Math.exp(-1 / (0.2 * rate)) // of the limiter
  const QUIET = 1e-15

  // a filter that gives all that is below, around and above its frequency at once
  const createCore = () => {
    let [one, two] = [0, 0]
    const core = {
      low: 0,
      band: 0, // 1 at its peak
      high: 0,
      run(x: number, g: number, k: number, a: number) {
        core.high = a * (x - (g + k) * one - two)
        const v = g * core.high + one
        one = g * core.high + v
        core.low = g * v + two
        two = g * v + core.low
        core.band = k * v
      },
      settle(isOff: boolean) {
        if (isOff || Math.abs(one) < QUIET) one = 0
        if (isOff || Math.abs(two) < QUIET) two = 0
      },
    }
    return core
  }
  const sides = [0, 1].map(() => ({
    lower: { core: createCore(), g: 0, a: 0 },
    upper: { core: createCore(), g: 0, a: 0 },
    last: createCore(), // the second one of a row, for the band between the peaks
    band: 0, // its level
  }))
  const now = { freq: 0, spread: 0, width: 0, q: 0 } // the frequency in octaves
  const types = [0, 0, 0, 0] // how much of each
  const wet = [0, 0]
  let last: PeaksParams | undefined
  let [amount, loudest, k, boost, level] = [0, 0, 1, 0, 0]

  const tune = (p: PeaksParams, isNew: boolean) => {
    const by = isNew ? 1 : SMOOTH
    now.freq += (Math.log2(p.peaksfreq) - now.freq) * by
    now.spread += (p.peaksspread - now.spread) * by
    now.width += (p.peakswidth - now.width) * by
    now.q += (p.peaksq - now.q) * by
    types.forEach((share, i) => (types[i] += ((i === p.type ? 1 : 0) - share) * by))
    const q = Q_FROM * (Q_TO / Q_FROM) ** now.q
    k = 1 / q
    boost = Math.max(0, q - 1) // a peak on top of what passes, as high as that of a filter
    level = LEVEL / Math.sqrt(Math.max(1, q)) // or the peaks would get much louder than the sound
  }
  const inRange = (hz: number) => Math.min(0.45 * rate, Math.max(20, hz))
  const place = (peak: { g: number; a: number }, hz: number) => {
    peak.g = Math.tan((Math.PI * hz) / rate)
    peak.a = 1 / (1 + peak.g * (peak.g + k))
  }
  // with what is added to the frequency, in Hz, and to the spread
  const placeAll = (hz: number, octaves: number) => {
    const middle = inRange(2 ** now.freq + hz)
    const spread = Math.max(0, now.spread + octaves)
    sides.forEach((side, c) => {
      const apart = 2 ** ((spread * (1 + (c ? 1 : -1) * now.width)) / 2)
      const [low, high] = [inRange(middle / apart), inRange(middle * apart)]
      place(side.lower, low)
      place(side.upper, high)
      const ratio = low / high
      const q = 1 / k
      const both = q / Math.hypot(1 - ratio ** 2, ratio * k) // the height of a peak, with what the other one adds
      side.band = BAND_LEVEL / Math.sqrt(Math.max(1, both))
    })
  }
  const filter = (x: number, { lower, upper, last, band }: (typeof sides)[number]) => {
    lower.core.run(x, lower.g, k, lower.a)
    upper.core.run(x, upper.g, k, upper.a)
    last.run(lower.core.high, upper.g, k, upper.a)
    return (
      types[0] * band * last.low +
      types[1] * level * (upper.core.low + boost * lower.core.band) +
      types[2] * level * (lower.core.high + boost * upper.core.band) +
      types[3] * level * (lower.core.low + upper.core.high)
    )
  }

  const NONE = [0]
  return function play(input: Float32Array[], output: Float32Array[], p: PeaksParams) {
    const { peaksfreqby: freqBy = NONE, peaksspreadby: spreadBy = NONE } = p
    const isFast = freqBy.length > 1 || spreadBy.length > 1
    const at = (by: Mod, i: number) => by[by.length > 1 ? i : 0]
    if (p.peaks > 0) last = { ...p } // what rings out keeps its settings, such as after a fill
    const size = output[0].length
    for (let start = 0; start < size; start += BLOCK) {
      if (last && (p.peaks > 0 || amount > 0)) {
        tune(last, amount === 0)
        placeAll(at(freqBy, start), at(spreadBy, start))
      }
      for (let i = start; i < Math.min(size, start + BLOCK); i++) {
        amount += (p.peaks - amount) * FADE
        if (p.peaks === 0 && amount < 1e-5) amount = 0 // then the sound passes as it is
        const left = input[0]?.[i] ?? 0
        const right = (input[1] ?? input[0])?.[i] ?? 0
        if (amount > 0) {
          if (isFast) placeAll(at(freqBy, i), at(spreadBy, i))
          wet[0] = filter(left, sides[0])
          wet[1] = filter(right, sides[1])
          loudest = Math.max(Math.abs(wet[0]), Math.abs(wet[1]), loudest * LET_GO)
        }
        const limit = 1 / Math.max(1, loudest / CEILING)
        output[0][i] = amount > 0 ? left + (wet[0] * limit - left) * amount : left
        if (output[1]) output[1][i] = amount > 0 ? right + (wet[1] * limit - right) * amount : right
      }
    }
    for (const { lower, upper, last } of sides)
      for (const core of [lower.core, upper.core, last]) core.settle(amount === 0)
  }
}

export const typeOf = ({ peakstype }: Controls) => ({ type: Math.max(0, TYPES.indexOf(String(peakstype))) })

const param = (name: string, [defaultValue, minValue, maxValue]: readonly number[]) => ({
  name,
  defaultValue,
  minValue,
  maxValue,
})
export const peaks = defineWorklet(
  'peaks',
  [
    ...PEAKS_CONTROLS.map((name) => param(name, SETTINGS[name])),
    param('type', [0, 0, TYPES.length - 1]),
    byMod('peaksfreqby'),
    byMod('peaksspreadby'),
  ],
  { createPeaks },
  `createPeaks(sampleRate)`,
)
