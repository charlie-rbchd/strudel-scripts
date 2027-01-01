import { defineWorklet } from '../shared/worklet'

// A ramp, a pulse made from that ramp, and a square an octave lower, locked together: the layout of Roland's Junos.
// And the hard sync of Winterbloom's Castor & Pollux: the ramp can run faster than the note, which restarts it.
// There, the square wave that drives the ramp also flips the sub, halfway between two restarts of the ramp. So the sub
// follows the sync (U9 in https://github.com/wntrblm/Castor_and_Pollux/blob/main/hardware/mainboard/castor.kicad_sch).
// The pulse is high while the ramp is above some level (U10), so the two make each other stronger. The other way around,
// they would cancel each other out, up to all of the note itself.
// Castor & Pollux is © 2020 Winterbloom / Alethea Katherine Flowers, and its hardware is under CERN-OHL-P v2. This is code
// of our own.
//
// It runs in an audio worklet (see worklet.ts), so it can't use anything from outside the function.
type Values = ArrayLike<number> // one for each sample, or a single one for all of them
export interface DcoParams {
  frequency: Values
  detune: Values // cents
  glide: Values // cents too, from the note before
  pulsewidth: Values // as in Strudel's pulse: 0 is a square, and the pulse gets narrower towards 1
  warp: Values // hard sync, as in Strudel's wavetables: up to 4 octaves at 1
  ramp: Values // levels
  pulse: Values
  sub: Values
}

export function createDco(rate: number, start: number) {
  const LEVEL = 0.255 // as loud as the synths of Strudel
  let note = 0 // phase of the note, from 0 to 1
  let phase = 0 // and of the ramp, which is the same without sync
  let high = false // the pulse, which is so at the end of the ramp
  let below = 1 // the sub
  let flipped = false // whether the sub did in this cycle of the ramp

  // Jumps are smoothed over four samples, or they would add false tones: the integral of a cubic B-spline
  const smooth = (t: number): number => {
    if (t > 0) return 1 - smooth(-t)
    if (t < -1) return Math.max(0, t + 2) ** 4 / 24
    const u = t + 1
    return 1 / 24 + u / 6 + (u * u) / 4 + u ** 3 / 6 - u ** 4 / 8
  }
  const next = [0, 0, 0, 0] // two samples back, up to the one after this
  // a jump that was `ago` samples ago, less than 1
  const jump = (height: number, ago: number) => {
    next[0] += height * smooth(ago - 2)
    next[1] += height * smooth(ago - 1)
    next[2] += height * (smooth(ago) - 1)
    next[3] += height * (smooth(ago + 1) - 1)
  }
  let [last, before] = [0, 0] // for making up for the highs that this takes away

  let [ramp, pulse, sub] = [0, 0, 0]
  let width = 0.5
  let speed = 0 // of the ramp, in cycles for each sample
  // the ramp for a part of this sample, which ends `ago` samples ago
  const run = (part: number, ago: number) => {
    let left = part
    while (left > 0) {
      // the next jump: the pulse goes high, the sub flips, or the ramp starts over
      const edge = Math.min(high ? 1 : 1 - width, flipped ? 1 : 0.5)
      const time = Math.max(0, (edge - phase) / speed)
      if (!(time <= left)) {
        phase += left * speed
        return
      }
      left -= time
      phase = Math.max(phase, edge)
      if (!high && edge === 1 - width) {
        jump(2 * pulse, ago + left)
        high = true
      } else if (!flipped) {
        jump(-2 * below * sub, ago + left)
        below = -below
        flipped = true
      } else {
        jump(-2 * ramp, ago + left)
        jump(-2 * pulse, ago + left)
        phase = 0
        high = false
        flipped = false
      }
    }
  }

  return function play(_: Float32Array[], [output]: Float32Array[], params: DcoParams, frame: number) {
    const { frequency, detune, glide, pulsewidth, warp } = params
    const each = (values: Values) => (values.length > 1 ? 1 : 0) // what to multiply the sample with, to find its value
    const [f, d, g, w, s] = [frequency, detune, glide, pulsewidth, warp].map(each)
    const [r, p, b] = [params.ramp, params.pulse, params.sub].map(each)
    let [cents, bend] = [NaN, 1]
    let [sync, faster] = [NaN, 1]
    for (let i = 0; i < output.length; i++) {
      if (frame + i < start) {
        output[i] = 0
        continue
      }
      const off = detune[i * d] + glide[i * g]
      if (off !== cents) bend = 2 ** ((cents = off) / 1200)
      if (warp[i * s] !== sync) faster = 16 ** Math.min(1, (sync = warp[i * s]) ** 2 || 0)
      const step = Math.min(0.45, Math.max(0, (frequency[i * f] * bend) / rate || 0)) // of the note
      speed = step * faster
      width = (1 - Math.min(0.96, Math.max(-0.96, pulsewidth[i * w] || 0))) / 2
      ramp = params.ramp[i * r]
      pulse = params.pulse[i * p]
      sub = params.sub[i * b]

      const time = (1 - note) / step // until the note starts over
      if (time <= 1) {
        run(time, 1 - time)
        jump(-2 * phase * ramp, 1 - time)
        if (high) jump(-2 * pulse, 1 - time)
        phase = 0
        high = false
        flipped = false
        run(1 - time, 0)
        note = (1 - time) * step
      } else {
        run(1, 0)
        note += step
      }
      // without the offset that a narrow pulse has
      next[2] += (2 * phase - 1) * ramp + ((high ? 1 : -1) - (2 * width - 1)) * pulse + below * sub

      const now = next[0]
      next[0] = next[1]
      next[1] = next[2]
      next[2] = next[3]
      next[3] = 0
      output[i] = LEVEL * (1.45 * last - 0.225 * (before + now))
      before = last
      last = now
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
export const dco = defineWorklet(
  'dco',
  [
    param('frequency', 440, -100000, 100000), // FM can take it anywhere
    param('detune', 0, -100000, 100000),
    param('glide', 0, -100000, 100000),
    param('pulsewidth', 0.5, -10, 10),
    param('warp', 0, -10, 10),
    param('ramp', 1, 0, 4),
    param('pulse', 0, 0, 4),
    param('sub', 0, 0, 4),
  ],
  { createDco },
  `createDco(sampleRate, options.start * sampleRate)`,
)
