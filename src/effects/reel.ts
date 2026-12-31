import type { LoopAnswer } from './loops'

// Keeps a loop: sends it to be saved while it plays, and puts one that was saved on the tape. A bit at a time, as this
// runs in the audio worklet (see worklet.ts), which is also why it can't use anything from outside the function.
export type ReelMessage =
  | { reel: string | null; at: number } // the name of the loop from then on, or none
  | { load: string; at: number; samples: Float32Array[] | null } // what was saved with that name, if it was. Again when that is replaced.
  | { save: true } // at once
  | { mark: number } // asks where in the loop it is at an audio time

// where the loop is on the tape
export interface Place {
  head: number
  until: number // the audio time at which the tape ends, in samples
  origin: number // that of the start of some loop
  there: number // samples that can be played
  length: number // of the loop
}

export function createReel(rate: number, tape: Float32Array[], send: (answer: LoopAnswer) => void) {
  const SIZE = tape[0].length
  const PART = 16384 // samples in a block, which is much faster than it plays
  const FADE = Math.round(0.01 * rate)
  const EVERY = 30 * rate // samples between two times that it is saved
  let name: string | null = null
  let isWaiting = false // for what was saved
  let coming: Extract<ReelMessage, { at: number }>[] = []
  let isChanged = false
  let since = 0 // samples since it was saved
  let isDone = false // for now, so it is saved at once
  let isOn = false
  let wasPlaying = false
  let last: Place | undefined
  // The loop as it was when this began, of which it did a part. It begins with what plays next, to stay ahead of that.
  interface Work extends Place {
    done: number
    name: string
    samples: Float32Array[]
  }
  let saving: Work | undefined
  let loading: (Work & { fresh: number }) | undefined // `fresh` is how many samples there are of what is new

  const startOf = ({ until, origin, length }: Place) => ((Math.round(until - origin) % length) + length) % length
  const save = (place: Place) => {
    saveMore(Infinity) // the one before, if it isn't done
    isChanged = isDone = false
    since = 0
    if (name === null || isWaiting || loading) return
    saving = { ...place, name, done: 0, samples: tape.map(() => new Float32Array(place.length)) }
  }
  const saveMore = (most: number) => {
    if (!saving) return
    const { head, there, length, samples, done, name } = saving
    const start = startOf(saving)
    const end = Math.min(length, done + most)
    for (let i = Math.max(done, length - there); i < end; i++) {
      const at = head - length + i
      // its end leads to its start, as in loop.ts
      const left = length - i
      const other = left < FADE && there > length + FADE ? 1 - left / FADE : 0
      for (let c = 0; c < 2; c++) {
        const x = tape[c][at & (SIZE - 1)]
        samples[c][(start + i) % length] = x + (other && (tape[c][(at - length) & (SIZE - 1)] - x) * other)
      }
    }
    saving.done = end
    if (end < length) return
    saving = undefined
    send({ reel: name, samples })
  }
  const loadMore = () => {
    if (!loading) return
    const { head, length, samples, done, fresh } = loading
    const start = startOf(loading)
    const size = samples[0].length
    const speed = Math.abs(size - length) <= 2 ? 1 : size / length // it fills the loop, whatever its length
    const end = Math.min(length, done + PART)
    const isTwice = 2 * length + FADE < SIZE
    for (let i = done; i < end; i++) {
      const place = ((start + i) % length) * speed
      const whole = Math.floor(place)
      const part = place - whole
      const at = head - length + i
      const isNew = length - i <= fresh
      for (let c = 0; c < 2; c++) {
        const data = samples[c]
        let x = data[whole % size]
        if (part > 0) {
          const [a, d] = [data[(whole - 1 + size) % size], data[(whole + 2) % size]]
          const next = data[(whole + 1) % size]
          x += 0.5 * part * (next - a + part * (2 * a - 5 * x + 4 * next - d + part * (3 * (x - next) + d - a)))
        }
        const index = at & (SIZE - 1)
        tape[c][index] = (isNew ? tape[c][index] : 0) + x
        if (isTwice) tape[c][(at - length) & (SIZE - 1)] = x // for undo, as if it had played before
      }
    }
    loading.done = end
    if (end === length) loading = undefined
  }

  return {
    receive(message: ReelMessage) {
      if ('at' in message) return void coming.push(message)
      if ('mark' in message) {
        const { origin = 0, length = 0 } = last ?? {}
        const place = ((message.mark * rate - origin) % length) + length
        return send({ marked: isOn && length ? (place % length) / length : null })
      }
      if (last && isOn && isChanged) save(last)
      saveMore(Infinity)
    },
    isBusy: () => coming.length > 0,
    changed: () => void (isChanged = true),
    done: () => void (isDone = true),
    // For each block, before it plays. `start` is the audio time of its start: only then the
    // rest of what a note sets is there too, such as how long the loop is. Returns how much there is to play when
    // that changes, and whether that is a loop that was saved.
    step(place: Place, start: number, size: number, on: boolean, playing: boolean) {
      last = place
      let there: number | undefined
      let isLoaded = false
      let isOnTime = false // it comes in with the note that has it, of which the start stays as it is
      if (isOn && !on) save(place)
      isOn = on
      if (wasPlaying && !playing) {
        name = null
        coming = []
        send({ stopped: true })
      }
      wasPlaying = playing
      const isDue = ({ at }: { at: number }) => at <= start / rate
      for (const message of coming.filter(isDue)) {
        if ('reel' in message) {
          if (message.reel === name) continue
          if (on) save(place)
          if (name !== null && message.reel !== null) there = 0 // another one starts empty
          name = message.reel
          isWaiting = name !== null
        } else if (name !== null && message.load === name) {
          const isReplaced = !isWaiting
          isWaiting = false
          const { samples } = message
          // or what it had would be saved over it
          if (isReplaced && saving?.name === name) saving = undefined
          if (!samples && isReplaced) {
            loading = undefined
            there = 0
            isChanged = false
          } else if (!samples) isChanged = true
          else {
            // what came in while it was loaded, unless that has the loop from before in it
            const fresh = isReplaced ? 0 : Math.max(0, Math.ceil(place.until - message.at * rate))
            loading = { ...place, name, done: 0, samples, fresh }
            there = (2 * place.length + FADE < SIZE ? 2 * place.length : place.length) + FADE
            isLoaded = true
            isOnTime = start - message.at * rate < 0.02 * rate
            isChanged = false
          }
        }
      }
      coming = coming.filter((message) => !isDue(message))
      since += size
      if (!isChanged) isDone = false
      if (on && isChanged && (since > EVERY || isDone) && !saving && !isWaiting && !loading) save(place)
      saveMore(PART)
      loadMore()
      return { there, isLoaded, isOnTime }
    },
  }
}
