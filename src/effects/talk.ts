import { defineWorklet } from '../shared/worklet'

// A filter with four peaks that turns into a voice, after Make Noise's QPAS. Where the peaks are and how loud each is
// makes the difference: an octave from each other and equally loud, or as the throat and the mouth have them.
//
// It runs in an audio worklet (see worklet.ts), so it can't use anything from outside the function.
const SETTINGS = {
  talk: [0, 0, 1], // default, from, to
  talkblend: [1, 0, 1],
  talkvowel: [0, 0, 1],
  talkfreq: [500, 50, 5000], // Hz
  talkspread: [0.5, 0, 1],
  talkq: [0.5, 0, 1],
} as const
export type TalkControl = keyof typeof SETTINGS
export const TALK_CONTROLS = Object.keys(SETTINGS) as TalkControl[]
export const talkDefault = (control: TalkControl) => SETTINGS[control][0]
export type TalkParams = Record<TalkControl, number>

// The peaks of a sung a, e, i, o and u, as Strudel's vowel has them: their frequency, and how loud they are
export const VOWELS: [hz: number[], gain: number[]][] = [
  [
    [660, 1120, 2750, 3000],
    [1, 0.5012, 0.0708, 0.0631],
  ],
  [
    [440, 1800, 2700, 3000],
    [1, 0.1995, 0.1259, 0.1],
  ],
  [
    [270, 1850, 2900, 3350],
    [1, 0.0631, 0.0631, 0.0158],
  ],
  [
    [430, 820, 2700, 3000],
    [1, 0.3162, 0.0501, 0.0794],
  ],
  [
    [370, 630, 2750, 3000],
    [1, 0.1, 0.0708, 0.0316],
  ],
]

export function createTalk(rate: number, vowels: typeof VOWELS) {
  const BLOCK = 32
  const PEAKS = 4
  const CEILING = 0.9
  const THROAT = 500 // Hz, of the first peak of a throat that doesn't say anything
  const TILT = 0.5 // a sawtooth has less of the highs than what those levels are for
  const WIDER = [1, 1.3, 1.8, 1.8] // the peaks of a voice get narrower towards the highs
  const APART = 0.35 // octaves between left and right, at most
  const [Q_FROM, Q_TO] = [1.5, 60]
  const LEVEL = 1.8 // for it to be about as loud as the sound
  const SMOOTH = 1 - Math.exp(-BLOCK / (0.008 * rate))
  const FADE = 1 - Math.exp(-1 / (0.01 * rate))
  const LET_GO = Math.exp(-1 / (0.2 * rate)) // of the limiter

  // the distance of each peak from the one of the throat, in octaves, and its level as a logarithm
  const places = vowels.map(([hz]) => hz.map((f) => Math.log2(f / THROAT)))
  const levels = vowels.map(([hz, gains]) => gains.map((gain, i) => Math.log(gain * (hz[i] / hz[0]) ** TILT)))
  const now = { talkblend: 0, talkvowel: 0, talkfreq: 0, talkspread: 0, talkq: 0 } // the frequency as a logarithm
  const names = Object.keys(now) as (keyof typeof now)[]
  const peaks = [0, 1].map(() => Array.from({ length: PEAKS }, () => ({ g: 0, k: 0, a: 0, level: 0, one: 0, two: 0 })))
  let last: TalkParams | undefined
  let amount = 0
  let loudest = 0
  const wet = [0, 0]

  const tune = () => {
    const at = now.talkvowel * (vowels.length - 1)
    const from = Math.min(vowels.length - 2, Math.floor(at))
    const mix = (a: number, b: number, x: number) => a + (b - a) * x
    const q = Q_FROM * (Q_TO / Q_FROM) ** now.talkq
    const isApart = Math.max(0, 2 * now.talkspread - 1)
    peaks.forEach((side, c) =>
      side.forEach((peak, i) => {
        const place = mix(i, mix(places[from][i], places[from + 1][i], at - from), now.talkblend)
        const loud = mix(0, mix(levels[from][i], levels[from + 1][i], at - from), now.talkblend)
        const octaves = place * 2 * now.talkspread + (c - 0.5) * isApart * APART
        const f = Math.min(0.45 * rate, Math.max(20, 2 ** (now.talkfreq + octaves)))
        peak.g = Math.tan((Math.PI * f) / rate)
        peak.k = 1 / (q * mix(1, WIDER[i], now.talkblend))
        peak.a = 1 / (1 + peak.g * (peak.g + peak.k))
        // every other one upside down, or they would cancel out between two of them
        peak.level = (i % 2 ? -1 : 1) * LEVEL * Math.sqrt(q) * Math.exp(loud) * peak.k
      }),
    )
  }

  return function play(input: Float32Array[], output: Float32Array[], p: TalkParams) {
    if (p.talk > 0) last = { ...p } // what rings out keeps its settings, such as after a fill
    const isOff = p.talk === 0 && amount === 0
    const size = output[0].length
    for (let start = 0; start < size; start += BLOCK) {
      if (last && !isOff) {
        for (const name of names) {
          const to = name === 'talkfreq' ? Math.log2(last[name]) : last[name]
          now[name] = amount === 0 ? to : now[name] + (to - now[name]) * SMOOTH
        }
        tune()
      }
      for (let i = start; i < Math.min(size, start + BLOCK); i++) {
        amount += (p.talk - amount) * FADE
        if (p.talk === 0 && amount < 1e-5) amount = 0 // then the sound passes as it is
        const dry = [input[0]?.[i] ?? 0, (input[1] ?? input[0])?.[i] ?? 0]
        if (amount === 0) {
          output.forEach((channel, c) => (channel[i] = dry[c]))
          continue
        }
        for (let c = 0; c < 2; c++) {
          wet[c] = 0
          for (const peak of peaks[c]) {
            const band = peak.a * (peak.one + peak.g * (dry[c] - peak.two))
            const low = peak.two + peak.g * band
            peak.one = 2 * band - peak.one
            peak.two = 2 * low - peak.two
            wet[c] += band * peak.level
          }
        }
        loudest = Math.max(Math.abs(wet[0]), Math.abs(wet[1]), loudest * LET_GO)
        const limit = 1 / Math.max(1, loudest / CEILING)
        output.forEach((channel, c) => (channel[i] = dry[c] + (wet[c] * limit - dry[c]) * amount))
      }
    }
    if (amount === 0) peaks.flat().forEach((peak) => (peak.one = peak.two = 0))
  }
}

export const talk = defineWorklet(
  'talk',
  TALK_CONTROLS.map((name) => {
    const [defaultValue, minValue, maxValue] = SETTINGS[name]
    return { name, defaultValue, minValue, maxValue }
  }),
  { createTalk },
  `createTalk(sampleRate, ${JSON.stringify(VOWELS)})`,
)
