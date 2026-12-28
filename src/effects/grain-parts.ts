/*!
 * The envelope, panning, randomness, limiter and reverb of the grains are ported to TypeScript from Beads:
 * https://github.com/pichenettes/eurorack/tree/master/beads
 *
 * Copyright 2014, 2017 Emilie Gillet (emilie.o.gillet@gmail.com)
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

// These run in an audio worklet (see worklet.ts), so they can't use anything from outside of themselves.

// The level of a grain over time, which lasts `length` samples. From 0 to 1, the shape goes from a rectangle, through a
// sharp attack that decays and a bell, to a slow attack that ends at once.
export function createEnvelope(rate: number, length: number, shape: number) {
  const sustain = Math.max(1 - 3 * shape, 0)
  let attack = Math.max((shape - 1 / 3) * 1.5, 0)
  if (attack < 0.5) attack = attack ** 3 * 4
  const release = (1 - attack) * (1 - sustain)
  const smoothness = attack < 0.5 ? 2 * attack : 2 - 2 * attack
  const steps = [
    1 / Math.max(length * attack, 0.0005 * rate * (1 + 3 * sustain)),
    1 / Math.max(length * sustain, 2),
    1 / Math.max(length * release, 0.01 * rate),
  ]
  let stage = 0 // attack, sustain, release, and 3 when it is over
  let phase = 0
  return {
    isDone: () => stage > 2,
    next() {
      if (stage > 2) return 0
      let level = 1
      if (stage !== 1) {
        const t = stage ? 1 - phase : phase
        const sharp = stage ? t * t * (t * t) : t
        level = sharp + (t * t * (3 - 2 * t) - sharp) * smoothness
      }
      phase += steps[stage]
      if (phase >= 1) {
        const over = (phase - 1) / steps[stage]
        stage++
        phase = stage > 2 ? 0 : over * steps[stage]
      }
      return level
    },
  }
}

// From -1 to 1, mostly around 0
export function randomAround() {
  const u = Math.random()
  return u * (u * (4 * u - 6) + 4) - 1
}

// How much of each input side goes to each output side: left to left, right to left, left to right, right to right.
// `spread` is how far from the middle it may go, with some always staying close.
export function randomPan(spread: number) {
  const pan = 0.5 + (Math.random() - 0.5) * Math.min(spread * Math.random(), 1)
  const side = 2 * Math.min(pan, 1 - pan) // 1 in the middle
  const [near, far] = [side * (2 - side), (1 - side) * (1 + side)]
  return pan < 0.5 ? [1, far, 0, near] : [near, 0, far, 1]
}

// Turns both sides down together when they get louder than `most`
export function createLimiter(decay: number, most: number) {
  let peak = 0.5
  let slow = 0.5
  return (left: number, right: number) => {
    const now = Math.min(40, Math.max(Math.abs(left), Math.abs(right)))
    peak += (now - peak) * (now > peak ? 0.1 : decay)
    slow += (peak - slow) * (peak > slow ? 0.5 : decay)
    return slow <= most ? 1 : most / slow
  }
}

// The Griesinger topology described in the Dattorro paper: 4 allpass diffusers on the input, then a loop of 2 times 2
// allpasses and a delay. The first diffuser and the two delays move slowly. The lengths are for 48 kHz.
export function createReverb(rate: number) {
  const MASK = 32767
  const data = new Float32Array(MASK + 1)
  const LENGTHS = [150, 214, 319, 527, 2182, 2690, 4501, 2525, 2197, 6312]
  const BASES = LENGTHS.map((_, i) => LENGTHS.slice(0, i).reduce((sum, length) => sum + length + 1, 0))
  const DIFFUSION = 0.625
  const DAMPING = 0.6
  let at = 0
  let sum = 0
  let before = 0 // what was last read
  let [lp1, lp2] = [0, 0]
  let time = 0
  let [slow, slower] = [0, 0] // from 0 to 1

  const pass = (line: number, amount: number) => {
    before = data[(at + BASES[line] + LENGTHS[line] - 1) & MASK]
    sum += before * amount
    data[(at + BASES[line]) & MASK] = sum
    sum = sum * -amount + before
  }
  const readAt = (line: number, delay: number, amount: number) => {
    const whole = Math.floor(delay)
    const a = data[(at + BASES[line] + whole) & MASK]
    const b = data[(at + BASES[line] + whole + 1) & MASK]
    sum += (a + (b - a) * (delay - whole)) * amount
  }

  // `out` has the sound of both sides and gets the reverb added. `mix` and `tail` go from 0 to 1.
  return (out: Float32Array | number[], mix: number, tail: number) => {
    at = (at - 1) & MASK
    if ((at & 31) === 0) {
      time += 32 / rate
      slow = 0.5 + 0.5 * Math.cos(2 * Math.PI * 0.5 * time)
      slower = 0.5 + 0.5 * Math.cos(2 * Math.PI * 0.3 * time)
    }
    const input = 0.2 * (1 - 0.333 * tail)
    const send = mix * (2 - mix)
    const dry = (1 - mix) * (1 + mix)

    sum = 0
    readAt(0, 10 + 80 * slow, 1)
    data[(at + BASES[0] + 100) & MASK] = sum
    sum = (out[0] + out[1]) * send * (2 - send) * input
    for (let line = 0; line < 4; line++) pass(line, DIFFUSION)
    const diffused = sum

    readAt(9, 6261 + 50 * slower, tail)
    sum = lp1 += DAMPING * (sum - lp1)
    pass(4, -DIFFUSION)
    pass(5, DIFFUSION)
    data[(at + BASES[6]) & MASK] = sum
    out[0] = out[0] * dry + (sum * 0.4) / input

    sum = diffused
    readAt(6, 4460 + 40 * slow, tail)
    sum = lp2 += DAMPING * (sum - lp2)
    pass(7, DIFFUSION)
    pass(8, -DIFFUSION)
    data[(at + BASES[9]) & MASK] = sum
    out[1] = out[1] * dry + (sum * 0.4) / input
  }
}
