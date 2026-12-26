import { describe, expect, it } from 'vitest'
import { createListener, createSinger, type Settings } from '../../src/live-input/corrector'
import { envelope, envelopeShift, pitchOf, RATE, voice } from './voice'

const BLOCK = 128
const createCorrector = (rate: number, one?: Parameters<typeof createSinger>[2]) => {
  const listener = createListener(rate)
  const singer = createSinger(rate, listener, one)
  return {
    process(input: Float32Array, output: Float32Array, settings: Settings) {
      listener.hear(input)
      singer.sing(output, settings)
    },
    pitch: () => listener.ago(0).pitch,
    goal: singer.goal,
  }
}
type Corrector = ReturnType<typeof createCorrector>
const correct = (
  input: Float32Array,
  settings: Partial<Settings>,
  see?: (t: number, c: Corrector) => void,
  one?: Parameters<typeof createSinger>[2],
) => {
  const all = {
    amount: 1,
    speed: 0,
    humanize: 0,
    flex: 0,
    vibrato: -1,
    breath: 1,
    gate: -100,
    harmony: 0,
    scale: 0b111111111111,
    target: -1,
    transpose: 0,
    loose: 0,
    formant: 0,
    ...settings,
  }
  const corrector = createCorrector(RATE, one)
  const output = new Float32Array(input.length)
  for (let i = 0; i + BLOCK <= input.length; i += BLOCK) {
    corrector.process(input.subarray(i, i + BLOCK), output.subarray(i, i + BLOCK), all)
    see?.(i / RATE, corrector)
  }
  return output
}
const level = (x: Float32Array) => {
  const middle = x.subarray(0.4 * RATE, 0.8 * RATE)
  return 10 * Math.log10(middle.reduce((sum, v) => sum + v * v, 0) / middle.length)
}
const cents = (x: Float32Array, note: number) => (pitchOf(x, 0.4, 0.8, note) - note) * 100

describe('the corrector', () => {
  it.each([40, 48, 57, 64, 76])('pulls a voice to the closest note, at the same level (%d)', (note) => {
    const sung = voice(0.9, () => note + 0.35)
    const corrected = correct(sung, {})
    expect(Math.abs(cents(corrected, note))).toBeLessThan(1)
    expect(Math.abs(level(corrected) - level(sung))).toBeLessThan(1)
  })

  it('applies a part of the correction', () => {
    const corrected = correct(
      voice(0.9, () => 57.4),
      { amount: 0.5 },
    )
    expect(cents(corrected, 57)).toBeCloseTo(20, 0)
  })

  it('arrives at the note in the time that the speed says', () => {
    const sung = voice(1.2, () => 57.4)
    const corrected = correct(sung, { speed: 0.6 })
    const off = (from: number) => (pitchOf(corrected, from, from + 0.06, 57.2) - 57) * 100
    expect(off(0.17)).toBeGreaterThan(10) // 40 cents to go, a third of the time
    expect(off(0.17)).toBeLessThan(20)
    expect(Math.abs(off(0.6))).toBeLessThan(3)
  })

  // the lowest, highest and average pitch over a stretch, as the corrector hears it
  const track = (x: Float32Array, from: number, to: number) => {
    const heard: number[] = []
    correct(x, { amount: 0 }, (t, c) => t >= from && t < to && c.pitch() && heard.push(c.pitch()))
    const mean = heard.reduce((sum, p) => sum + p, 0) / heard.length
    return { width: Math.max(...heard) - Math.min(...heard), mean }
  }

  it('leaves the vibrato in held notes, around the right pitch', () => {
    // 30 cents too high, with a vibrato of 5 Hz that is 40 cents wide
    const sung = voice(1.6, (t) => 57.3 + 0.2 * Math.sin(2 * Math.PI * 5 * t))
    const plain = correct(sung, {})
    const human = correct(sung, { humanize: 1 })
    expect(track(plain, 0.8, 1.4).width).toBeLessThan(0.15)
    expect(track(human, 0.8, 1.4).width).toBeGreaterThan(0.3)
    expect(track(human, 0.8, 1.4).mean).toBeCloseTo(57, 1)
    expect(track(human, 0.05, 0.13).width).toBeLessThan(0.15) // it starts as tight as without
    const half = track(correct(sung, { humanize: 0.3 }), 0.8, 1.4).width
    expect(half).toBeGreaterThan(0.15)
    expect(half).toBeLessThan(track(human, 0.8, 1.4).width)
  })

  it('only corrects close to a note with flex', () => {
    const off = (sung: number, flex: number) =>
      cents(
        correct(
          voice(0.9, () => sung),
          { flex },
        ),
        57,
      )
    expect(Math.abs(off(57.1, 0.5))).toBeLessThan(1) // close: corrected
    expect(off(57.4, 0.5)).toBeGreaterThan(25) // far: mostly left alone
    expect(off(57.4, 1)).toBeGreaterThan(38)
    expect(Math.abs(off(57.4, 0))).toBeLessThan(1)
  })

  it('lets slides through with flex, instead of stepping', () => {
    const sing = (t: number) => 50 + 5 * t
    // the largest distance from what was sung, once the pitch is known
    const farthest = (flex: number) => {
      let most = 0
      const corrected = correct(voice(1.2, sing), { flex })
      correct(corrected, { amount: 0 }, (t, c) => {
        if (t > 0.2 && t < 1.1 && c.pitch()) most = Math.max(most, Math.abs(c.pitch() - sing(t - 0.01)))
      })
      return most
    }
    expect(farthest(0)).toBeGreaterThan(0.4)
    expect(farthest(1)).toBeLessThan(0.25)
  })

  const vibrato = (width: number, hz = 5.5) => voice(1.6, (t) => 57.3 + (width / 2) * Math.sin(2 * Math.PI * hz * t))

  it.each([0, 0.5, 1, 2, 3])('makes a vibrato %d times as wide', (times) => {
    for (const hz of [4.5, 6.5])
      for (const amount of [0, 1]) {
        const { width, mean } = track(correct(vibrato(0.4, hz), { amount, vibrato: times }), 0.7, 1.4)
        expect(Math.abs(width - 0.4 * times)).toBeLessThan(0.17)
        expect(Math.abs(mean - (amount ? 57 : 57.3))).toBeLessThan(0.05)
      }
  })

  it('keeps a wide vibrato on one note', () => {
    const { width, mean } = track(correct(vibrato(1.4), { vibrato: 1 }), 0.7, 1.4)
    expect(width).toBeGreaterThan(1.2)
    expect(width).toBeLessThan(1.6)
    expect(Math.abs(mean - 57)).toBeLessThan(0.07)
  })

  it('takes neither slides nor other notes for a vibrato', () => {
    for (const sing of [
      (t: number) => 50 + 6 * t,
      (t: number) => [50.3, 52.2, 55.4, 53.3, 57.2, 50.1][Math.floor(t * 5) % 6],
    ]) {
      const sung = voice(1.6, sing)
      const [plain, tripled] = [correct(sung, {}), correct(sung, { vibrato: 3 })]
      expect(plain.reduce((most, v, i) => Math.max(most, Math.abs(v - tripled[i])), 0)).toBeLessThan(0.02)
    }
  })

  it('stays within a scale', () => {
    const scale = [0, 3, 5, 7, 10].reduce((bits, note) => bits | (1 << note), 0) // C minor pentatonic
    const corrected = correct(
      voice(0.9, () => 57.1),
      { scale },
    )
    expect(Math.abs(cents(corrected, 58))).toBeLessThan(1)
  })

  it.each([
    [60, 2, 64], // from C, a third is major
    [62, 2, 65], // from D, it is minor
    [60, -2, 57],
    [60, 4, 67],
    [59, 7, 71],
    [60, 30, 72], // an octave at most
  ])('sings in the scale of C major: from %d, %d steps away is %d', (note, harmony, expected) => {
    const scale = [0, 2, 4, 5, 7, 9, 11].reduce((bits, n) => bits | (1 << n), 0)
    const sung = voice(0.9, () => note + 0.3)
    expect(Math.abs(cents(correct(sung, { scale, harmony }), expected))).toBeLessThan(1)
    // without correction, it is as far off as the voice
    expect(Math.abs(cents(correct(sung, { scale, harmony, amount: 0 }), expected + 0.3))).toBeLessThan(1)
  })

  it('follows a melody, in the octave of the voice', () => {
    const corrected = correct(
      voice(0.9, () => 52),
      { target: 80 },
    )
    expect(Math.abs(cents(corrected, 56))).toBeLessThan(1)
  })

  it.each([-7, -4, 4, 7])('keeps the vowel when it moves by %d semitones', (transpose) => {
    const sung = voice(0.9, () => 50)
    const moved = correct(sung, { transpose })
    expect(Math.abs(envelopeShift(envelope(sung, 50), envelope(moved, 50 + transpose)))).toBeLessThanOrEqual(0.5)
  })

  it.each([-12, -5, 5, 12])('transposes by %d semitones, also without correction', (transpose) => {
    for (const amount of [0, 1]) {
      const sung = voice(0.9, () => 50.3)
      const moved = correct(sung, { amount, transpose })
      expect(Math.abs(cents(moved, (amount ? 50 : 50.3) + transpose))).toBeLessThan(1)
      expect(Math.abs(level(moved) - level(sung))).toBeLessThan(3)
    }
  })

  it.each([-12, -7, -3, 4, 7, 12])('moves the formants by %d semitones, and not the pitch', (formant) => {
    for (const note of [40.2, 50.3]) {
      const sung = voice(0.9, () => note)
      const moved = correct(sung, { amount: 0, formant })
      expect(Math.abs(cents(moved, note))).toBeLessThan(1)
      expect(Math.abs(level(moved) - level(sung))).toBeLessThan(3)
      const found = envelopeShift(envelope(sung, note), envelope(moved, note))
      expect(Math.abs(found - formant)).toBeLessThanOrEqual(0.5)
    }
  })

  it('leaves nothing of the old pitch an octave up, in a voice that changes', () => {
    // swelling 10 times a second, so no pulse is like the one before it
    const sung = voice(0.9, () => 50).map((v, i) => v * (1 + 0.5 * Math.sin((2 * Math.PI * 10 * i) / RATE)))
    const moved = correct(sung, { amount: 0, transpose: 12 })
    // by how much each period differs from what lies between its neighbors, in dB
    const period = Math.round(RATE / (440 * 2 ** ((62 - 69) / 12)))
    let [apart, all] = [0, 0]
    for (let i = 0.3 * RATE; i < 0.8 * RATE; i++) {
      apart += (moved[i] - (moved[i - period] + moved[i + period]) / 2) ** 2
      all += moved[i] ** 2
    }
    expect(10 * Math.log10(apart / all)).toBeLessThan(-30)
  })

  it.each([{ transpose: 12 }, { harmony: 12 }])('gets softer higher up, with %o', (settings) => {
    const sung = voice(0.9, () => 50)
    const bright = (x: Float32Array, note: number) => {
      const levels = envelope(x, note)
      const mean = (from: number, to: number) => {
        const some = levels.filter(([height]) => height >= from && height < to)
        return some.reduce((sum, [, dB]) => sum + dB, 0) / some.length
      }
      return mean(95, 105) - mean(55, 70) // 2 to 3.5 kHz, against up to 470 Hz
    }
    const change = bright(correct(sung, settings), 62) - bright(correct(sung, { harmony: 0 }), 62)
    expect(change).toBeLessThan(-3)
    expect(change).toBeGreaterThan(-9)
  })

  it('moves both at the same time, without a jump when they change', () => {
    const sung = voice(1.2, () => 45)
    const all = {
      amount: 0,
      speed: 0,
      humanize: 0,
      flex: 0,
      vibrato: -1,
      breath: 1,
      gate: -100,
      harmony: 0,
      scale: 4095,
      target: -1,
      transpose: 0,
      loose: 0,
      formant: 0,
    }
    const corrector = createCorrector(RATE)
    const output = new Float32Array(sung.length)
    for (let i = 0; i + BLOCK <= sung.length; i += BLOCK) {
      const t = i / RATE
      all.transpose = all.formant = t < 0.2 ? 0 : 12 * Math.sin((t - 0.2) * 40)
      corrector.process(sung.subarray(i, i + BLOCK), output.subarray(i, i + BLOCK), all)
    }
    const steepest = (x: Float32Array) => x.reduce((most, v, i) => Math.max(most, Math.abs(v - (x[i - 1] ?? 0))), 0)
    // an octave up, everything is twice as steep
    expect(steepest(output)).toBeLessThan(steepest(correct(sung, { amount: 0, transpose: 12, formant: 12 })) * 1.5)
  })

  it('finds the pitch soon, and in the right octave', () => {
    for (const [sing, options] of [
      [(t: number) => 45 + 20 * t, {}],
      [(t: number) => 57 + 0.6 * Math.sin(2 * Math.PI * 5.5 * t), {}],
      [() => 52, { noise: 0.03 }],
      [() => 50, { formants: [280, 2200, 2900] }],
      [() => 70, { formants: [300, 800, 2300] }],
    ] as const) {
      let first = 0
      let worst = 0
      correct(voice(1, sing, options as object), {}, (t, c) => {
        if (c.pitch() && !first) first = t
        if (t > 0.05) worst = Math.max(worst, Math.abs(c.pitch() - sing(t)))
      })
      expect(first).toBeLessThan(0.03)
      expect(worst).toBeLessThan(0.3)
    }
  })

  it('leaves noise and silence alone', () => {
    let seed = 1
    const noise = Float32Array.from({ length: RATE }, () => (seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5)
    expect(Math.abs(level(correct(noise, {})) - level(noise))).toBeLessThan(1)
    expect(Math.max(...correct(new Float32Array(RATE / 2), {}))).toBe(0)
  })

  describe('without breath', () => {
    const loud = (x: Float32Array, from = 0, to = x.length / RATE) =>
      10 * Math.log10(x.subarray(from * RATE, to * RATE).reduce((sum, v) => sum + v * v, 1e-12) / ((to - from) * RATE))
    let seed = 1
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5

    it('leaves out breaths', () => {
      let v = 0
      const breath = Float32Array.from({ length: RATE }, () => (v += (random() - v) * 0.2) * 0.3)
      expect(loud(correct(breath, { breath: 0 }), 0.2)).toBeLessThan(loud(breath) - 30)
      expect(loud(correct(breath, { breath: 0.1 }), 0.2)).toBeCloseTo(loud(breath, 0.2) - 20, 0)
    })

    it.each([42, 50, 65])('keeps what is sung, but for its first moments (%d)', (note) => {
      const sung = new Float32Array(RATE)
      sung.set(
        voice(0.6, () => note),
        0.2 * RATE,
      )
      const [all, without] = [correct(sung, {}), correct(sung, { breath: 0 })]
      expect(Math.abs(loud(without, 0.25, 0.8) - loud(all, 0.25, 0.8))).toBeLessThan(0.5)
      expect(loud(without, 0, 0.2)).toBeLessThan(-100)
    })
  })

  describe('with a gate', () => {
    const loud = (x: Float32Array, from = 0, to = x.length / RATE) =>
      10 * Math.log10(x.subarray(from * RATE, to * RATE).reduce((sum, v) => sum + v * v, 1e-12) / ((to - from) * RATE))
    const hum = (level: number) =>
      Float32Array.from(
        { length: RATE },
        (_, i) => Math.SQRT2 * 10 ** (level / 20) * Math.sin((2 * Math.PI * 120 * i) / RATE),
      )

    it('is silent below its level', () => {
      expect(loud(correct(hum(-50), { gate: -45 }))).toBeLessThan(-70)
      expect(loud(correct(hum(-40), { gate: -45 }), 0.2)).toBeCloseTo(-40, 0)
      expect(loud(correct(hum(-50), { gate: -100 }), 0.2)).toBeCloseTo(-50, 0)
    })

    it('stays open a little below it, so that it does not flutter', () => {
      const fading = hum(-40).map((v, i) => (i < RATE / 2 ? v : v * 0.4)) // down to -48 dB
      expect(loud(correct(fading, { gate: -45 }), 0.7)).toBeCloseTo(-48, 0)
    })

    it.each([120, 250, 600])('leaves out typing, however loud (%d Hz)', (hz) => {
      const typing = new Float32Array(2 * RATE)
      let seed = 1
      for (let start = 0.05; start < 1.8; start += 0.14)
        for (let i = 0; i < 0.12 * RATE; i++) {
          const t = i / RATE
          const noise = (seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5
          const ring = 0.15 * Math.sin(2 * Math.PI * hz * t) * Math.exp(-t / 0.012)
          typing[Math.floor(start * RATE) + i] += ring + 0.3 * noise * Math.exp(-t / 0.004)
        }
      expect(loud(correct(typing, { gate: -45 }))).toBeLessThan(loud(typing) - 25)
    })

    it.each([42, 50, 65])('keeps what is sung, but for its first moments (%d)', (note) => {
      const sung = new Float32Array(RATE)
      sung.set(
        voice(0.6, () => note),
        0.2 * RATE,
      )
      const [all, gated] = [correct(sung, {}), correct(sung, { gate: -45 })]
      expect(Math.abs(loud(gated, 0.25, 0.8) - loud(all, 0.25, 0.8))).toBeLessThan(0.5)
      expect(loud(gated, 0, 0.2)).toBeLessThan(-100)
    })
  })

  it('sings several notes with one listener, each as it would alone', () => {
    const sung = voice(0.9, () => 50.3)
    const settings = { amount: 1, speed: 0, humanize: 0, flex: 0, vibrato: -1, breath: 1, gate: -100 }
    const notes = [0, 4, -5].map((transpose) => ({
      ...settings,
      harmony: 0,
      scale: 4095,
      target: -1,
      formant: 0,
      loose: 0,
      transpose,
    }))
    const listener = createListener(RATE)
    const singers = notes.map(() => createSinger(RATE, listener))
    const outputs = notes.map(() => new Float32Array(sung.length))
    for (let i = 0; i + BLOCK <= sung.length; i += BLOCK) {
      listener.hear(sung.subarray(i, i + BLOCK))
      singers.forEach((singer, n) => singer.sing(outputs[n].subarray(i, i + BLOCK), notes[n]))
    }
    outputs.forEach((output, n) => expect(output).toEqual(correct(sung, notes[n])))
  })

  describe('when it is late', () => {
    const start = 0.3 * RATE
    const late = (seconds: number, input: Float32Array, settings: Partial<Settings>) =>
      correct(input, { ...settings, loose: 1 }, undefined, { behind: seconds / 0.035 })
    const onset = (x: Float32Array) => x.findIndex((v) => Math.abs(v) > 0.01)

    it.each([40, 52, 69])('transposes a note from its first moment (%d)', (note) => {
      const sung = new Float32Array(0.9 * RATE)
      sung.set(
        voice(0.6, () => note),
        start,
      )
      // by how much the first two periods after the start look like the next ones, at the new pitch
      const alike = (x: Float32Array) => {
        const period = Math.round(RATE / (440 * 2 ** ((note + 7 - 69) / 12)))
        const from = onset(x) + Math.round(0.003 * RATE)
        let [product, energy] = [0, 0]
        for (let i = from; i < from + 2 * period; i++) {
          product += 2 * x[i] * x[i + period]
          energy += x[i] ** 2 + x[i + period] ** 2
        }
        return product / energy
      }
      expect(alike(correct(sung, { amount: 0, transpose: 7 }))).toBeLessThan(0.8)
      const waited = late(0.015, sung, { amount: 0, transpose: 7 })
      expect(alike(waited)).toBeGreaterThan(0.85)
      expect((onset(waited) - start) / RATE).toBeLessThan(0.025)
    })

    it('does not lose the start of a note to the gate, or as a breath', () => {
      const sung = new Float32Array(0.9 * RATE)
      sung.set(
        voice(0.6, () => 45),
        start,
      )
      const first = (x: Float32Array) => {
        const from = onset(late(0.03, sung, {}))
        return 10 * Math.log10(x.subarray(from, from + 0.04 * RATE).reduce((sum, v) => sum + v * v, 0))
      }
      const [all, some] = [late(0.03, sung, {}), late(0.03, sung, { breath: 0, gate: -45 })]
      expect(first(some)).toBeGreaterThan(first(all) - 0.5)
    })

    it('goes to the next note when the sound does, not before', () => {
      const later = 12 * BLOCK
      const sung = voice(1, (t) => (t < 0.5 ? 47 : 50))
      const scale = (1 << 9) | (1 << 4) // A and E: down by 2 semitones first, then up by 2
      const [now, waited] = [late(0, sung, { scale }), late(later / RATE, sung, { scale })]
      // where in its cycle the voice is can differ, so allow for that
      let most = 0
      for (let off = -300; off <= 300; off += 2) {
        let [product, energy] = [0, 0]
        for (let i = 0.45 * RATE; i < 0.52 * RATE; i++) {
          product += 2 * now[i] * waited[i + later + off]
          energy += now[i] ** 2 + waited[i + later + off] ** 2
        }
        most = Math.max(most, product / energy)
      }
      expect(most).toBeGreaterThan(0.7) // about 0.5 when it goes there too early
    })
  })

  describe('when it is loose', () => {
    const sung = voice(3, () => 50)
    const singers = [
      { seed: 1, behind: 0 },
      { seed: 2, behind: 0.5 },
      { seed: 3, behind: 1 },
    ]
    const drift = (loose: number, one: (typeof singers)[number]) => {
      const x = correct(sung, { loose }, undefined, one)
      return [0.4, 0.8, 1.2, 1.6, 2, 2.4].map((t) => (pitchOf(x, t, t + 0.4, 50) - 50) * 100)
    }

    it('strays a little from the pitch, each in its own way', () => {
      const all = singers.map((one) => drift(1, one))
      all.forEach((cents) => {
        expect(Math.max(...cents.map(Math.abs))).toBeLessThan(16)
        expect(Math.max(...cents) - Math.min(...cents)).toBeGreaterThan(4)
      })
      const apart = all[0].map((cents, i) => Math.abs(cents - all[1][i]))
      expect(Math.max(...apart)).toBeGreaterThan(5)
      drift(0, singers[1]).forEach((cents) => expect(Math.abs(cents)).toBeLessThan(1))
    })

    it('starts later, by up to 35 ms', () => {
      const late = voice(0.6, () => 50)
      late.fill(0, 0, 0.2 * RATE)
      const onsets = singers.map((one) =>
        correct(late, { loose: 1 }, undefined, one).findIndex((v) => Math.abs(v) > 0.01),
      )
      const after = onsets.map((onset) => (onset - onsets[0]) / RATE)
      expect(after[1]).toBeCloseTo(0.0175, 2)
      expect(after[2]).toBeCloseTo(0.035, 2)
    })

    it('does not click when that changes', () => {
      const listener = createListener(RATE)
      const singer = createSinger(RATE, listener, { behind: 1 })
      const output = new Float32Array(RATE)
      const all = { amount: 0, speed: 0, humanize: 0, flex: 0, vibrato: -1, breath: 1, gate: -100 }
      const rest = { harmony: 0, scale: 4095, target: -1, transpose: 0, formant: 0 }
      for (let i = 0; i + BLOCK <= output.length; i += BLOCK) {
        listener.hear(sung.subarray(i, i + BLOCK))
        const loose = 0.5 - 0.5 * Math.cos((2 * Math.PI * 3 * i) / RATE)
        singer.sing(output.subarray(i, i + BLOCK), { ...all, ...rest, loose })
      }
      const steepest = (x: Float32Array) => x.reduce((most, v, i) => Math.max(most, Math.abs(v - (x[i - 1] ?? 0))), 0)
      expect(steepest(output)).toBeLessThan(steepest(correct(sung, { amount: 0 })) * 1.5)
    })
  })

  it('is behind by less than a period', () => {
    const sung = voice(0.8, () => 45)
    const start = 0.3 * RATE
    sung.fill(0, 0, start)
    const heard = correct(sung, {}).findIndex((v) => Math.abs(v) > 0.01)
    const sang = sung.findIndex((v) => Math.abs(v) > 0.01)
    expect((heard - sang) / RATE).toBeLessThan(1 / 110 + 0.005)
  })
})
