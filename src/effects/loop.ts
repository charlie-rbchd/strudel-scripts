// Sound on sound, for looper(): the tape of the grains as a loop. What was recorded comes back after a while, to be recorded again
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
  // what would have been heard without a change to the tape, which fades out, but isn't recorded
  const heard = tape.map(() => new Float32Array(FADE))
  const gone = tape.map(() => new Float32Array(FADE))
  let left = 0 // samples of that
  const rest = [0, 0]

  const read = (data: Float32Array, length: number, head: number, there: number) => {
    const delay = length - (ran % length)
    return delay > there ? 0 : data[(head - delay) & (SIZE - 1)] * Math.min(1, (there - delay) / EDGE)
  }
  // While nothing is recorded, the newest sound is followed by that of one time around before. So it ends as what came
  // before that.
  const join = (head: number, there: number) => {
    joined = length
    for (const data of tape)
      for (let i = 1; i < FADE; i++) {
        const at = (head - i) & (SIZE - 1)
        const before = i + length > there ? 0 : data[(at - length) & (SIZE - 1)]
        data[at] += (before - data[at]) * (1 - i / FADE)
      }
  }
  const soon = (data: Float32Array, i: number, head: number, there: number) => {
    const delay = length - ((ran + i) % length)
    return delay > there ? 0 : data[(head - delay) & (SIZE - 1)]
  }
  // these go around a change to the tape
  const leave = (head: number, there: number) =>
    heard.forEach((data, c) => data.forEach((_, i) => (data[i] = soon(tape[c], i, head, there))))
  const arrive = (head: number, there: number) => {
    gone.forEach((data, c) => data.forEach((_, i) => (data[i] = heard[c][i] - soon(tape[c], i, head, there))))
    left = FADE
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
    leave,
    arrive,
    rest,
    // What comes back now. `there` is how many samples there are to play.
    next(head: number, there: number) {
      for (let c = 0; c < 2; c++) {
        now[c] = read(tape[c], length, head, there)
        if (fading > 0) now[c] += ((read(tape[c], before, head, there) - now[c]) * fading) / FADE
      }
      if (fading > 0) fading--
      for (let c = 0; c < 2; c++) rest[c] = left > 0 ? (gone[c][FADE - left] * left) / FADE : 0
      if (left > 0) left--
      return now
    },
    // how long ago the last layer began: the last time around in which something was added, which ended `quiet` samples ago
    layer: (quiet: number) => Math.max(quiet, FADE) + length,
    // Puts back what there was `since` samples ago. The tape still has it. Returns whether it does.
    undo(head: number, there: number, since: number) {
      const times = Math.ceil(since / length) - 1
      const split = since - times * length // later than this, it takes yet another time around to get to before that
      if (since + length > SIZE) return false
      const at = (delay: number) => (head - delay) & (SIZE - 1)
      leave(head, there)
      // from one delay to a shorter one
      const copy = (from: number, to: number, times: number) => {
        for (let delay = from; delay > to;) {
          const before = delay + times * length
          const isGone = before > there // from before the loop began
          const most = isGone ? Math.min(delay - to, before - there) : delay - to
          const size = Math.min(Math.ceil(most), SIZE - at(before), SIZE - at(delay))
          for (const data of tape)
            if (isGone) data.fill(0, at(delay), at(delay) + size)
            else data.copyWithin(at(delay), at(before), at(before) + size)
          delay -= size
        }
      }
      copy(length, split, times)
      copy(split, 0, times + 1)
      for (const data of tape)
        for (let i = 0; i < Math.min(FADE, split); i++)
          data[at(split - i)] += (data[at(split - i + times * length)] - data[at(split - i)]) * (1 - i / FADE)
      arrive(head, there)
      joined = 0
      return true
    },
    // goes on while nothing is recorded
    hold(head: number, there: number) {
      if (joined !== length) join(head, there)
      ran++
    },
    // the same while it can't be heard, so that it is in time when it can
    pass: () => void ran++,
    // Puts what it played since then on the tape, so that recording goes on in time. Returns how far that is.
    resume(head: number, there: number, isOn: boolean) {
      const count = isOn ? ran % length : 0
      ran = joined = 0
      for (let done = 0; done < count;) {
        const from = (head - length + done) & (SIZE - 1)
        const to = (head + done) & (SIZE - 1)
        const size = Math.min(count - done, SIZE - from, SIZE - to)
        for (const data of tape) data.copyWithin(to, from, from + size)
        done += size
      }
      // the tape has something else from before the loop began
      const empty = length - there
      for (let i = 0; i < Math.min(count, empty + EDGE); i++)
        for (const data of tape) data[(head + i) & (SIZE - 1)] *= Math.max(0, i - empty) / EDGE
      return count
    },
  }
}
