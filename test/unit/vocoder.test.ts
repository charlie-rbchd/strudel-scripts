import { describe, expect, it } from 'vitest'
import { createEar, createFilters, createVocoder } from '../../src/live-input/vocoder'
import { envelope, pitchOf, RATE } from './voice'

const vocode = (sung: Float32Array, sound: Float32Array, bands = 16) => {
  const ear = createEar(RATE, createFilters(RATE, bands))
  const play = createVocoder(RATE, createFilters(RATE, bands), ear)
  const output = new Float32Array(sound.length)
  for (let i = 0; i + 128 <= sound.length; i += 128) {
    ear.hear(sung.subarray(i, i + 128))
    play(sound.subarray(i, i + 128), output.subarray(i, i + 128))
  }
  return output
}
const saw = (hz: number, level = 0.3) =>
  Float32Array.from({ length: RATE }, (_, i) => level * 2 * (((hz * i) / RATE) % 1) - level)
const noise = (level: number) => {
  let seed = 7
  return Float32Array.from({ length: RATE }, () => level * ((seed = (seed * 16807) % 2147483647) / 1073741823.5 - 1))
}
const loud = (x: Float32Array, from = 0.4, to = 0.8) =>
  10 * Math.log10(x.subarray(from * RATE, to * RATE).reduce((sum, v) => sum + v * v, 1e-12) / ((to - from) * RATE))
const atLevel = (x: Float32Array, dB: number) => {
  const gain = 10 ** ((dB - loud(x)) / 20)
  return x.map((v) => v * gain)
}
// a buzz through the resonances of a vowel, with more above 2 kHz than voice() has
const sing = (formants: number[], hz = 110) => {
  const buzz = saw(hz)
  const out = new Float32Array(RATE)
  formants.forEach((f, k) => {
    const r = Math.exp((-Math.PI * (80 + 40 * k)) / RATE)
    let [a, b] = [0, 0]
    for (let i = 0; i < RATE; i++) {
      const y = buzz[i] * (1 - r) + 2 * r * Math.cos((2 * Math.PI * f) / RATE) * a - r * r * b
      ;[a, b] = [y, a]
      out[i] += y
    }
  })
  return atLevel(out, -20)
}
const midi = (hz: number) => 69 + 12 * Math.log2(hz / 440)
// how much louder it is around one frequency than around another
const between = (x: Float32Array, note: number, hz: number, other: number) => {
  const all = envelope(x, note)
  const near = (f: number) => Math.max(...all.filter(([h]) => Math.abs(h - midi(f)) < 3).map(([, v]) => v))
  return near(hz) - near(other)
}

const [AH, EE] = [
  [750, 1200, 2600],
  [300, 2300, 3000],
]

describe('the vocoder', () => {
  it('has the pitch of the sound, not of the voice', () => {
    expect(Math.abs(pitchOf(vocode(sing(AH), saw(220)), 0.4, 0.8, 57) - 57)).toBeLessThan(0.02)
  })

  it.each([8, 16, 32])('has the vowels of the voice, with %d bands', (bands) => {
    const [ah, ee] = [AH, EE].map((vowel) => vocode(sing(vowel), saw(110), bands))
    expect(between(ah, 45, 750, 300) - between(ee, 45, 750, 300)).toBeGreaterThan(8) // 17 in the voice
  })

  it.each([4, 16, 40])('is about as loud as the sound, with %d bands', (bands) => {
    const sound = saw(110)
    expect(Math.abs(loud(vocode(sing(AH), sound, bands)) - loud(sound))).toBeLessThan(6)
  })

  it('is silent without the voice, and without the sound', () => {
    const silence = new Float32Array(RATE)
    expect(loud(vocode(silence, saw(110)))).toBeLessThan(-100)
    expect(loud(vocode(noise(0.3), silence))).toBeLessThan(-100)
  })

  it('stops soon after the voice does', () => {
    const sung = sing(AH).fill(0, 0.5 * RATE)
    const output = vocode(sung, saw(110))
    expect(loud(output, 0.65, 0.8) - loud(output, 0.3, 0.45)).toBeLessThan(-40)
  })

  it('makes consonants out of noise, for a sound that has nothing up there', () => {
    const sine = Float32Array.from({ length: RATE }, (_, i) => 0.3 * Math.sin((2 * Math.PI * 220 * i) / RATE))
    const hiss = noise(0.2).map((x, i, all) => x - (all[i - 1] ?? 0)) // mostly high, as an "s"
    expect(loud(vocode(hiss, sine))).toBeGreaterThan(-25)
  })
})
