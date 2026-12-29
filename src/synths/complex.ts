import { defineWorklet } from '../shared/worklet'

// A sine that gets brighter as you fold it, and a second one that moves its phase: what a complex oscillator is, after
// Buchla's 259 and Make Noise's DPO. The first can also move the phase of the second, and its own.
//
// It runs in an audio worklet (see worklet.ts), so it can't use anything from outside the function.
type Values = ArrayLike<number> // one for each sample, or a single one for all of them
export interface ComplexParams {
  frequency: Values
  detune: Values // cents
  glide: Values // cents too, from the note before
  warp: Values // how much it is folded
  bias: Values // from folds that are the same up and down, to ones that aren't
  width: Values // how differently the left and the right are folded
  cross: Values // from the second to the first
  ratio: Values // of the pitch of the second
  back: Values // from the first to the second
  self: Values // from the first to itself
  across: Values // from the second to how far the first is folded
  sub: Values // the level of a sine an octave lower
}

export function createComplex(rate: number, start: number) {
  const LEVEL = 0.17 // on average (RMS), about as loud as the synths of Strudel
  const MOST = 12 // radians: how far the sine is folded at 1
  const TURN = 2 * Math.PI

  const SIZE = 2048
  const table = Float32Array.from({ length: SIZE + 2 }, (_, i) => Math.sin((TURN * i) / SIZE))
  const sine = (turns: number) => {
    const at = (turns - Math.floor(turns)) * SIZE // up to SIZE itself, for a tiny bit below 0
    const i = at | 0
    return table[i] + (table[i + 1] - table[i]) * (at - i)
  }

  // The sine is folded by another sine, with a bit of its third harmonic for the corners. The strength of what comes out
  // is then known from the Bessel functions: J0 is how much it is off the middle, and J1 is the note itself. With
  // these, the note can stay as it is while the rest changes. The first terms of their usual series for large and small
  // values are close enough.
  const CORNERS = -1 / 9 // as in a triangle
  const FINE = 16 // steps for each radian
  const TOP = MOST * 1.5 // with everything up
  const bessel = [0, 1].map((n) =>
    Float32Array.from({ length: 6 * TOP * FINE + 2 }, (_, i) => {
      const x = i / FINE
      if (x > 8) {
        const [p, q] = n ? [1 + 15 / 128 / x ** 2, 3 / 8 / x] : [1 - 9 / 128 / x ** 2, -1 / 8 / x]
        const angle = x - (n / 2 + 0.25) * Math.PI
        return Math.sqrt(2 / Math.PI / x) * (p * Math.cos(angle) - q * Math.sin(angle))
      }
      let term = n ? x / 2 : 1
      let all = term
      for (let k = 1; k < 24; k++) all += term *= -(x * x) / 4 / k / (k + n)
      return all
    }),
  )
  const j = (n: number, x: number) => {
    const at = x * FINE
    const i = at | 0
    return bessel[n][i] + (bessel[n][i + 1] - bessel[n][i]) * (at - i)
  }

  // It runs four times as fast, as what is above the highest tone would come back as false ones. This takes that out.
  const TIMES = 4
  const TAPS = 48
  const taps = Float32Array.from({ length: TAPS }, (_, i) => {
    const x = i - (TAPS - 1) / 2
    const window = 0.42 - 0.5 * Math.cos((TURN * (i + 0.5)) / TAPS) + 0.08 * Math.cos((2 * TURN * (i + 0.5)) / TAPS)
    return (Math.sin((Math.PI * x) / TIMES) / (Math.PI * x)) * window
  })
  const sum = taps.reduce((all, x) => all + x, 0)
  taps.forEach((x, i) => (taps[i] = x / sum))
  const LOWS = 1 - Math.exp((-TURN * 8) / rate)
  const createSide = () => ({
    gain: 0, // how far it is folded
    folds: 0, // how loud that is, next to the note
    note: 0, // what the folds have of the note, and how far they are off the middle
    middle: 0,
    heard: new Float32Array(2 * TAPS), // twice, so that it can always be read in one go
    low: 0,
  })
  const sides = [createSide(), createSide()]
  let place = 0
  const down = (side: (typeof sides)[0]) => {
    let all = 0
    for (let i = 0; i < TAPS; i++) all += side.heard[place + i] * taps[i]
    side.low += (all - side.low) * LOWS // two sines at the same pitch can be off the middle as well
    return all - side.low
  }

  let [first, second] = [0, 0] // phases, from 0 to 1
  let [last, before] = [0, 0] // what the first was
  let [level, offset] = [0, 0]
  let [fold, uneven, wide, moved] = [NaN, NaN, NaN, NaN]
  let half = 0 // the phase of the sub
  const gainOf = (side: number) =>
    MOST *
    (Math.min(1, Math.max(0, fold)) || 0) ** 1.5 *
    (1 + (side ? 0.5 : -0.5) * (Math.min(1, Math.max(0, wide)) || 0))
  let [levelled, wait] = [true, 0]
  // the levels that go with a fold
  const setLevels = () => {
    offset = (Math.min(1, Math.max(0, uneven)) || 0) / 4 // of a turn
    const cos = (n: number) => sine(n * offset + 0.25)
    const powers = sides.map((side) => {
      const x = side.gain
      // when the fold moves, all of this is an average of a few places
      const places = moved > 0 ? [-0.98, -0.83, -0.56, -0.2, 0.2, 0.56, 0.83, 0.98] : [0]
      side.note = side.middle = 0
      let all = 0
      for (const place of places) {
        const y = Math.min(TOP, Math.abs(x + place * moved))
        const sign = x + place * moved < 0 ? -1 : 1
        side.note += (2 * sign * (j(1, y) * cos(1) + CORNERS * j(1, 3 * y) * cos(3))) / places.length
        side.middle += (j(0, y) * sine(offset) + CORNERS * j(0, 3 * y) * sine(3 * offset)) / places.length
        const [two, four, six] = [2, 4, 6].map((n) => j(0, n * y) * cos(n))
        all += ((1 - two) / 2 + (CORNERS ** 2 * (1 - six)) / 2 + CORNERS * (two - four)) / places.length
      }
      return Math.max(1e-9, all - side.middle ** 2 - side.note ** 2 / 2)
    })
    const power = (powers[0] + powers[1]) / 2
    // as loud on both sides, as far as that goes
    sides.forEach((side, i) => (side.folds = FOLDS * Math.min(2, Math.sqrt(power / powers[i]))))
    level = LEVEL / Math.sqrt(0.5 + FOLDS * FOLDS * power)
  }
  const FOLDS = 1.4 // how loud the folds are, next to the note

  return function play(_: Float32Array[], output: Float32Array[], params: ComplexParams, frame: number) {
    const { frequency, detune, glide, warp, bias, width, cross, ratio, back, self, across, sub } = params
    const each = (values: Values) => (values.length > 1 ? 1 : 0) // what to multiply the sample with, to find its value
    const [f, d, g, w, b, s] = [frequency, detune, glide, warp, bias, width].map(each)
    const [c, r, k, m, a, o] = [cross, ratio, back, self, across, sub].map(each)
    const amount = (x: number, most: number) => ((Math.min(1, Math.max(0, x)) || 0) * most) / TURN
    let [cents, bend] = [NaN, 1]
    for (let i = 0; i < output[0].length; i++) {
      if (frame + i < start) {
        output.forEach((side) => (side[i] = 0))
        continue
      }
      const off = detune[i * d] + glide[i * g]
      if (off !== cents) bend = 2 ** ((cents = off) / 1200)
      const move = 7 * (Math.min(1, Math.max(0, across[i * a])) || 0) ** 1.5 // radians
      if (warp[i * w] !== fold || bias[i * b] !== uneven || width[i * s] !== wide || move !== moved) {
        ;[fold, uneven, wide, moved] = [warp[i * w], bias[i * b], width[i * s], move]
        sides.forEach((side, n) => (side.gain = gainOf(n)))
        levelled = false
      }
      // not for each sample, as an envelope would make that a lot of work
      if (wait > 0) wait--
      if (!levelled && wait === 0) {
        setLevels()
        ;[levelled, wait] = [true, 8]
      }
      const step = Math.min(0.45, Math.max(-0.45, (frequency[i * f] * bend) / rate || 0)) / TIMES
      const other = Math.min(0.45, Math.max(-0.45, step * ratio[i * r] || 0))
      // high notes get less of it, or they would go over what can be played
      const swing = Math.min(move, 0.12 / Math.abs(other || 1e-9))
      const room = (0.45 / (1 + sides[1].gain + swing) - Math.abs(step)) / Math.abs(other || 1e-9)
      const to = Math.min(amount(cross[i * c] * Math.abs(cross[i * c]), 6), Math.max(0, room) / TURN)
      const from = amount(back[i * k] * Math.abs(back[i * k]), 4)
      // most of the way it is a ramp that gets sharper, and only the end is noise
      const x = Math.min(1, Math.max(0, self[i * m])) || 0
      const own = (1.7 * x + 2.3 * x ** 10) / TURN
      const isWide = wide > 0

      for (let n = 0; n < TIMES; n++) {
        first += step
        first -= Math.floor(first)
        second += other
        second -= Math.floor(second)
        const mean = (last + before) / 2 // or it would jump back and forth
        const mover = sine(second + from * mean)
        const now = sine(first + to * mover + own * mean)
        before = last
        last = now
        place = (place + 1) % TAPS
        for (let x = 0; x < (isWide ? 2 : 1); x++) {
          const side = sides[x]
          const plain = sine(((side.gain + swing * mover) * now) / TURN + offset)
          const folded = plain + CORNERS * plain * (3 - 4 * plain * plain) // the sine of three times that
          const rest = folded - side.note * now - side.middle
          side.heard[place] = side.heard[place + TAPS] = level * (now + side.folds * rest)
        }
        if (!isWide) sides[1].heard[place] = sides[1].heard[place + TAPS] = sides[0].heard[place]
      }
      place = (place + 1) % TAPS // the oldest one
      const left = down(sides[0])
      if (!isWide) sides[1].low = sides[0].low
      const right = isWide ? down(sides[1]) : left
      place = (place + TAPS - 1) % TAPS
      half += (step * TIMES) / 2
      half -= Math.floor(half)
      const low = LEVEL * Math.SQRT2 * (sub[i * o] || 0) * sine(half) // as loud as the note, at 1
      output[0][i] = left + low
      if (output[1]) output[1][i] = right + low
    }
  }
}

const param = (name: string, defaultValue: number, minValue: number, maxValue: number) => ({
  name,
  defaultValue,
  minValue,
  maxValue,
  each: true,
})
export const complex = defineWorklet(
  'complex',
  [
    param('frequency', 440, -100000, 100000), // FM can take it anywhere
    param('detune', 0, -100000, 100000),
    param('glide', 0, -100000, 100000),
    param('warp', 0, -10, 10),
    param('bias', 0, -10, 10),
    param('width', 0, -10, 10),
    param('cross', 0, -10, 10),
    param('ratio', 1, 0, 1000),
    param('back', 0, -10, 10),
    param('self', 0, -10, 10),
    param('across', 0, -10, 10),
    param('sub', 0, 0, 4),
  ],
  { createComplex },
  `createComplex(sampleRate, options.start * sampleRate)`,
)
