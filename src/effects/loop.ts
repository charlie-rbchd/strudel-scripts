// Sound on sound: the tape of the grains as a loop. What was recorded comes back after a while, to be recorded again
// along with what is new.
//
// It runs in an audio worklet (see worklet.ts), so it can't use anything from outside the function.
export function createLoop(rate: number, tape: Float32Array[]) {
  const SIZE = tape[0].length
  const FADE = Math.round(0.01 * rate)
  const EDGE = 0.005 * rate // samples, over which the oldest sound comes in
  let length = 0 // samples
  let before = 0 // its length until it changed
  let fading = 0
  let ran = 0 // samples that it went on by itself, while nothing is recorded
  let joined = 0 // the length for which its end leads to its start
  const now = [0, 0]

  const read = (data: Float32Array, length: number, head: number, there: number) => {
    const delay = length - (ran % length)
    return delay > there ? 0 : data[(head - delay) & (SIZE - 1)] * Math.min(1, (there - delay) / EDGE)
  }
  // While nothing is recorded, the newest sound is followed by that of one time around before. So it ends as what came
  // before that.
  const join = (head: number) => {
    joined = length
    for (const data of tape)
      for (let i = 1; i < FADE; i++) {
        const at = (head - i) & (SIZE - 1)
        data[at] += (data[(at - length) & (SIZE - 1)] - data[at]) * (1 - i / FADE)
      }
  }
  return {
    set(wanted: number) {
      let to = Math.max(2 * FADE, Math.round(wanted))
      while (to > SIZE - 2 * FADE) to = Math.round(to / 2) // stays in rhythm
      if (!length) length = to
      if (to === length || fading > 0) return
      before = length
      length = to
      fading = FADE
    },
    length: () => length,
    // What comes back now. `there` is how many samples there are to play.
    next(head: number, there: number) {
      for (let c = 0; c < 2; c++) {
        now[c] = read(tape[c], length, head, there)
        if (fading > 0) now[c] += ((read(tape[c], before, head, there) - now[c]) * fading) / FADE
      }
      if (fading > 0) fading--
      return now
    },
    // goes on while nothing is recorded
    hold(head: number) {
      if (joined !== length) join(head)
      ran++
    },
    // Puts what it played since then on the tape, so that recording goes on in time. Returns how far that is.
    resume(head: number, isOn: boolean) {
      const count = isOn ? ran % length : 0
      ran = joined = 0
      for (let done = 0; done < count;) {
        const from = (head - length + done) & (SIZE - 1)
        const to = (head + done) & (SIZE - 1)
        const size = Math.min(count - done, SIZE - from, SIZE - to)
        for (const data of tape) data.copyWithin(to, from, from + size)
        done += size
      }
      return count
    },
  }
}
