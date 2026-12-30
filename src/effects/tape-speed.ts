import { defineWorklet } from '../shared/worklet'

// Plays what it hears at another speed, or backwards. A live sound can't be played faster than it comes in, or
// backwards before it was heard, so it goes in pieces, on the beat:
// - slower: from the start of the piece, until the next one begins
// - backwards: the piece before
// - faster: from so long ago that it has caught up at the end of the piece
//
// It runs in an audio worklet (see worklet.ts), so it can't use anything from outside the function.
export interface TapeSpeedSettings {
  tapespeed: number
  tapelength: number // cycles in a piece
  cycle: number // seconds
  origin: number // the audio time at which some cycle starts
  open: number // 0 while the track is muted
}
export function createTapeSpeed(rate: number) {
  const SIZE = 2 ** Math.ceil(Math.log2(40 * rate)) // samples that are recorded, enough to turn a long loop around
  const SLIDE = 0.05 * rate // samples, time constant from one speed to another, within a piece
  const FADE = Math.round(0.005 * rate) // from one place to another
  const EDGE = 3 // samples behind the newest one, for reading between them
  const FARTHEST = SIZE - 2 * FADE - 8
  const SHORTEST = 0.02 * rate
  const ON_TIME = 0.01 * rate // a change this close to the start of a piece belongs to it

  const tape = [new Float32Array(SIZE), new Float32Array(SIZE)]
  let head = 0 // the newest sample
  let isLive = true // then it passes the sound as it is
  let speed = 1
  let delay = 0 // samples behind the newest one
  let piece = NaN
  let last = 1 // the speed it was given
  let old: { delay: number; speed: number; isLive: boolean; level: number }[] = [] // what fades out
  const levelNow = () => old.reduce((rest, { level }) => rest - level, 1)

  const jump = (to: number, live = false) => {
    old.push({ delay, speed, isLive, level: levelNow() })
    isLive = live
    delay = live ? 0 : Math.min(FARTHEST, Math.max(EDGE, to))
  }
  const at = (data: Float32Array, delay: number) => {
    const place = head - delay + SIZE
    const whole = Math.floor(place)
    const part = place - whole
    const a = data[(whole - 1) & (SIZE - 1)]
    const b = data[whole & (SIZE - 1)]
    if (part === 0) return b
    const c = data[(whole + 1) & (SIZE - 1)]
    const d = data[(whole + 2) & (SIZE - 1)]
    return b + 0.5 * part * (c - a + part * (2 * a - 5 * b + 4 * c - d + part * (3 * (b - c) + d - a)))
  }
  const read = (data: Float32Array, { delay, speed, isLive }: { delay: number; speed: number; isLive: boolean }) => {
    if (isLive) return data[head]
    // faster than it was recorded, the highest tones would fold back, so this takes what is in between along
    const steps = Math.max(1, Math.ceil(Math.abs(speed)))
    let sum = 0
    for (let i = 0; i < steps; i++) sum += at(data, delay + (i * speed) / steps)
    // it stands still at 0, and is silent then
    return (sum / steps) * Math.min(1, Math.abs(speed) * 5)
  }

  return function play(input: Float32Array[], output: Float32Array[], p: TapeSpeedSettings, frame: number) {
    const target = p.open > 0.5 ? p.tapespeed : 1
    let length = Math.max(SHORTEST, p.tapelength * p.cycle * rate)
    while (length * Math.abs(1 - target) > FARTHEST - SLIDE) length /= 2

    for (let i = 0; i < output[0].length; i++) {
      head = (head + 1) & (SIZE - 1)
      for (let c = 0; c < 2; c++) tape[c][head] = (input[c] ?? input[0])?.[i] ?? 0

      const time = (frame + i - p.origin * rate) / length
      const now = Math.floor(time + 1e-6)
      const since = Math.max(0, time - now) * length
      if (target === 1) {
        if (!isLive) jump(0, true)
        speed = 1
      } else {
        const isOnTime = target !== last && since < ON_TIME // then it is at that speed at once, to be on the beat
        if (isOnTime || (now !== piece && !isLive)) {
          jump(target > 1 ? (target - 1) * (length - since) : (1 - target) * since)
          if (isOnTime) speed = target
        } else if (isLive) jump(EDGE)
        speed += (target - speed) / SLIDE
        delay += 1 - speed
        if (delay < EDGE) {
          if (target > 1 && speed > 1) jump((target - 1) * (length - since))
          delay = Math.max(EDGE, delay)
        }
        if (delay > FARTHEST) jump(EDGE)
      }
      piece = now
      last = target

      const current = { delay, speed, isLive }
      const level = old.length ? levelNow() : 1
      for (let c = 0; c < output.length; c++) {
        let y = read(tape[c], current) * level
        for (const head of old) y += read(tape[c], head) * head.level
        output[c][i] = y
      }
      if (old.length) {
        for (const head of old) {
          head.level -= 1 / FADE
          if (!head.isLive) head.delay = Math.max(EDGE, head.delay + 1 - head.speed)
        }
        old = old.filter(({ level }) => level > 1e-6)
      }
    }
  }
}

export const tapeSpeed = defineWorklet(
  'tape-speed',
  [
    { name: 'tapespeed', defaultValue: 1, minValue: -4, maxValue: 4 },
    { name: 'tapelength', defaultValue: 1, minValue: 0, maxValue: 1000 },
    { name: 'cycle', defaultValue: 2, minValue: 0.01, maxValue: 1000 },
    { name: 'origin', defaultValue: 0, minValue: 0, maxValue: 100000 },
    { name: 'open', defaultValue: 1, minValue: 0, maxValue: 1 },
  ],
  { createTapeSpeed },
  `createTapeSpeed(sampleRate)`,
)
