// Realtime pitch correction for one voice.
//
// It finds the period of the voice, and plays it again as short grains of two periods each, a period apart in
// the input. Closer together in the output they sound higher, further apart lower. What is inside a grain
// doesn't change, so the vowels stay what they are. Playing the grains themselves faster or slower does the
// opposite: it moves the vowels (the formants), as a smaller or larger throat would, and keeps the pitch.
//
// Each grain has one pulse of the voice in its middle. With parts of two, they would cancel some of the harmonics.
// Going up, there are more grains than pulses. Playing some pulses twice would turn every change of the voice
// into stairs, which are heard as the old pitch, so each grain is a blend of the two pulses around it.
//
// A grain is played while it is still coming in, so the output is behind by less than one period: 5 ms on average
// for a low voice. Played faster, a grain has to wait for its end: up to one more period, an octave up.
//
// Finding the pitch is most of the work, and the same for every note of a harmony. So one listener does that for
// all of them, and each note has a singer, which only decides where the pitch goes and plays the grains.
//
// Both run in an audio worklet, which gets them as text (see tuner.ts). So they can't use anything from outside
// their function, and aren't classes: Strudel can't read the fields of one. They allocate nothing once they run.
//
// Both work in blocks of 128 samples, as the worklet does. The listener looks at the pitch once for each.

export interface Settings {
  amount: number // how much of the correction is applied, from 0 to 1
  speed: number // seconds until it is at the note, or 95% of the way. 0 is at once.
  humanize: number // how much slower it gets on held notes, from 0 to 1, so that their vibrato stays
  flex: number // how close to a note it has to be to get corrected, from 0 (anywhere) to 1 (very close)
  vibrato: number // times the vibrato that was sung. Below 0 to correct it like the rest.
  scale: number // the notes it can go to: a bit for each pitch class, the lowest one for C
  target: number // a MIDI note to go to instead, in the octave closest to the voice. Below 0 for none.
  breath: number // how loud sounds without a pitch are, from 0 to 1
  wait: number // seconds to hold the sound back, so that the pitch of a note is known when it starts
  gate: number // dB, the level below which there is silence. At -100 there is no gate.
  harmony: number // steps of the scale on top of the note, up or down
  transpose: number // semitones on top of the correction
  loose: number // from 0 to 1, how far this singer strays from the others, in time and in pitch
  formant: number // semitones by which the formants move. Up sounds smaller, down larger.
}

export function createListener(rate: number) {
  const SIZE = 1 << 14 // samples of input to keep, a power of two
  const MASK = SIZE - 1
  const HOP = 128 // samples between two looks at the pitch
  const LOWEST = 65 // Hz
  const HIGHEST = 1100
  const SUNG = 0.015 // seconds for which a pitch has to last to count as singing: breaths have one for a moment

  // what it hears, for each of the latest looks
  const heard = Array.from({ length: 128 }, () => ({
    pitch: 0, // the MIDI note, or 0 without one
    found: false, // whether this look found it. The pitch stays for a moment when one doesn't.
    period: rate / 200, // in samples. Without a pitch, that of the latest one.
    pulse: 0, // where the latest pulse was
    vibrato: 0, // semitones from the middle of the vibrato
  }))
  let count = 0 // of looks
  const ago = (looks: number) => heard[(count - 1 - looks) & (heard.length - 1)]

  const recent = new Float32Array(SIZE) // the input
  const coarse = new Float32Array(SIZE) // the same at a fraction of the rate, to look for the period in
  const step = Math.max(1, Math.round(rate / 12000)) // of that fraction
  const match = new Float32Array(Math.ceil(rate / step / LOWEST) + 3) // how much the voice resembles itself, by period
  let sum = 0
  let time = 0
  let period = rate / 200
  let pitch = 0
  let quiet = 0 // looks in a row without a pitch
  let sung = 0 // and with one
  let lastSung = -Infinity // when there last was a pitch that lasted
  let mark = 0 // the latest pulse

  const trail = new Float32Array(512) // the latest pitches, one for each look that found one
  let looks = 0
  let turns = [0, 0, 0] // at which look the pitch last changed direction
  let direction = 1
  let extreme = 0 // the furthest that the pitch went in this direction, and when
  let extremeAt = 0
  let turnedAt = 0 // the pitch at the last turn
  let swing = 0 // semitones between the last two
  let swungBefore = 0 // and between the two before those
  let wobble = 0 // semitones from the middle of the vibrato
  let sure = 0 // whether there is a vibrato, moving between 0 and 1

  const energy = { now: 0, before: 0, at: -1 } // of the latest 10 ms or so, and of those before it

  function hear(input: Float32Array) {
    for (let i = 0; i < input.length; i++) {
      recent[time & MASK] = input[i]
      sum += input[i]
      time++
      if (time % step === 0) {
        coarse[(time / step) & MASK] = sum / step
        sum = 0
      }
    }
    look()
  }

  function look() {
    const found = findPeriod()
    count++
    const now = ago(0)
    if (found) {
      const starts = !pitch
      quiet = 0
      period = found
      pitch = 69 + 12 * Math.log2(rate / found / 440)
      if (++sung * HOP >= SUNG * rate) lastSung = time
      follow(starts)
      now.vibrato = findVibrato(starts)
    } else if (++quiet > 2) pitch = sung = 0
    mark += Math.floor((time - mark) / period) * period
    now.found = found > 0
    now.pitch = pitch
    now.period = period
    now.pulse = mark
  }

  // how loud the latest 10 ms or so are, and those before them
  function loudness() {
    if (energy.at === time) return energy
    const length = Math.round(Math.ceil((0.01 * rate) / period) * period) // whole periods, or it would vary
    energy.at = time
    energy.now = energy.before = 0
    for (let i = 1; i <= length; i++) {
      energy.now += recent[(time - i) & MASK] ** 2 / length
      energy.before += recent[(time - i - length) & MASK] ** 2 / length
    }
    return energy
  }

  // How much the latest part of a signal resembles what came `lag` samples before it, from -1 to 1
  function alike(signal: Float32Array, end: number, lag: number, length: number) {
    let [product, energy] = [0, 1e-9]
    for (let i = 1; i <= length; i++) {
      const a = signal[(end - i) & MASK]
      const b = signal[(end - i - lag) & MASK]
      product += a * b
      energy += a * a + b * b
    }
    return (2 * product) / energy
  }
  // where between three neighbors the highest point is, from -0.5 to 0.5
  function top(a: number, b: number, c: number) {
    const curve = a - 2 * b + c
    return curve < 0 ? (0.5 * (a - c)) / curve : 0
  }

  // the period in samples, or 0
  function findPeriod() {
    const end = Math.floor(time / step) + 1
    const shortest = Math.floor(rate / step / HIGHEST)
    const longest = match.length - 2

    let energy = 0
    for (let i = 1; i <= longest; i++) energy += coarse[(end - i) & MASK] ** 2
    if (energy / longest < 1e-6) return 0 // below -60 dB

    // compare about one period with the one before it, but at least 6 ms
    const least = Math.round((rate / step) * 0.006)
    let highest = 0
    let below = false // it always resembles itself right away, so start once it no longer does
    for (let lag = 1; lag <= longest + 1; lag++) {
      const m = alike(coarse, end, lag, Math.max(least, lag))
      match[lag] = m
      if (m < 0.3) below = true
      if (!below) match[lag] = 0
      else if (lag >= shortest && m > highest) highest = m
    }
    if (highest < 0.75) return 0
    // several periods resemble each other as well, so take the first that is about as good as the best
    let lag = shortest
    while (
      lag <= longest &&
      !(match[lag] > highest * 0.92 && match[lag] >= match[lag - 1] && match[lag] >= match[lag + 1])
    )
      lag++
    if (lag > longest) return 0

    // look closer, in the input itself
    const guess = Math.round((lag + top(match[lag - 1], match[lag], match[lag + 1])) * step)
    const length = Math.max(least * step, guess)
    let best = guess
    let [before, at, after] = [0, -1, 0]
    let previous = alike(recent, time, guess - step - 1, length)
    let current = alike(recent, time, guess - step, length)
    for (let l = guess - step; l <= guess + step; l++) {
      const following = alike(recent, time, l + 1, length)
      if (current > at) [best, before, at, after] = [l, previous, current, following]
      previous = current
      current = following
    }
    return best + top(before, at, after)
  }

  // Bring the mark to where the energy of the latest period is, which is at its pulse. A little at a time, since
  // every move is heard as a change of pitch, and less so for a sound without clear pulses.
  function follow(atOnce: boolean) {
    let [re, im, energy] = [0, 0, 1e-9]
    const start = time - Math.round(period)
    for (let i = start; i < time; i++) {
      const e = recent[i & MASK] ** 2
      re += e * Math.cos((2 * Math.PI * (i - start)) / period)
      im += e * Math.sin((2 * Math.PI * (i - start)) / period)
      energy += e
    }
    const clear = Math.hypot(re, im) / energy
    if (clear < 0.05) return
    const off = start + (Math.atan2(im, re) / (2 * Math.PI)) * period - mark
    mark += (off - Math.round(off / period) * period) * (atOnce ? 1 : 0.1 * clear)
  }

  const similar = (a: number, b: number) => a < 2 * b && b < 2 * a

  // How far the pitch is from the middle of a vibrato now, or 0 without one. A vibrato is a pitch that goes up and
  // down 3.5 to 9 times a second, so it takes about a cycle to recognize. A slide or another note isn't one.
  function findVibrato(starts: boolean) {
    const second = rate / HOP // in looks
    if (starts) {
      extreme = turnedAt = pitch
      wobble = sure = swing = 0
      turns = [-second, -second, -second]
      looks = extremeAt = 0
    }
    trail[looks % trail.length] = pitch
    if ((pitch - extreme) * direction >= 0) {
      extreme = pitch
      extremeAt = looks
    } else if (Math.abs(pitch - extreme) > 0.05) {
      swungBefore = swing
      swing = Math.abs(extreme - turnedAt)
      turnedAt = extreme
      turns = [turns[1], turns[2], extremeAt]
      direction = -direction
      extreme = pitch
      extremeAt = looks
    }
    const [a, b, c] = turns
    const [shortest, longest] = [second / 18, second / 7] // half a cycle
    let regular = Math.min(b - a, c - b) >= shortest && Math.max(b - a, c - b, (looks - c) / 1.3) <= longest
    // both halves alike, or it could be the melody of speech
    regular &&= similar(b - a, c - b) && similar(swing, swungBefore)
    if (regular) {
      // the average of a whole cycle is its middle
      let sum = 0
      for (let i = 0; i < c - a; i++) sum += trail[(looks - i + trail.length) % trail.length]
      const off = pitch - sum / (c - a)
      if (Math.abs(off) < swing * 0.75 + 0.1) wobble = off
      else {
        regular = false // on its way to another note
        turns = [-second, -second, -second]
      }
    }
    looks++
    sure += ((regular ? 1 : 0) - sure) * (1 - Math.exp(-HOP / rate / 0.03))
    return sure * wobble
  }

  // the input between two samples (Catmull-Rom)
  function read(at: number) {
    const i = Math.floor(at)
    const t = at - i
    const a = recent[(i - 1) & MASK]
    const b = recent[i & MASK]
    const c = recent[(i + 1) & MASK]
    const d = recent[(i + 2) & MASK]
    return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)))
  }

  return { hear, ago, loudness, read, time: () => time, lastSung: () => lastSung }
}

export type Listener = ReturnType<typeof createListener>

// `seed` tells singers apart that are loose, and those that are `behind`, from 0 to 1, are late by that much.
export function createSinger(
  rate: number,
  { ago, time, lastSung, loudness, read }: Listener,
  { seed = 0, behind = 0 } = {},
) {
  const HOP = 128
  const HOLD = 0.08 // seconds before a breath or the gate comes in
  const LASTS = 0.025 // seconds for which a sound has to last to open the gate
  const LATEST = 0.035 // seconds by which a loose singer is late
  const STRAY = 0.15 // semitones by which one is out of tune, at most
  const SOFTER = 0.5 // dB for each semitone up
  const SOFT = 1 - Math.exp((-2 * Math.PI * 600) / rate) // for 600 Hz
  const [opening, closing] = [0.004, 0.025].map((seconds) => 1 - Math.exp(-1 / rate / seconds))

  let voice = ago(0) // what is sung at the time that is played
  let waits = 0 // looks for which the sound is held back
  let hadPitch = false
  let goal = 0 // the note the voice is pulled to, or 0
  let held = 0 // seconds on the same note
  let shift = 0 // semitones of correction that are applied now
  let bent = 0 // the same for what is added to the vibrato, or taken from it
  let interval = 0 // the same for the harmony
  let transposed = 0 // the same for the transposition
  let stray = 0 // the same for being loose
  let ratio = 1 // how fast grains are played, which moves the formants
  let loud = 0 // looks in a row with a sound that opens the gate
  let lastLoud = -Infinity // when it last was open
  let level = 1 // of the output
  let softness = 1 // how much of the rest is left, less for a voice that is moved up
  let low = 0 // the part of the output below SOFT

  let next = 0 // when the pulse of the next grain is due
  const grains = Array.from({ length: 16 }, () => ({
    from: 0,
    at: 0,
    half: 1,
    ratio: 1,
    gain: 0,
    back: 0,
    blend: 0,
    on: false,
  }))

  // the block that the listener just heard
  function sing(output: Float32Array, settings: Settings) {
    setWait(Math.round(((settings.wait + LATEST * behind * settings.loose) * rate) / HOP))
    adjust(settings)
    const now = time() - waits * HOP // the end of what is played
    const start = now - output.length
    // open quickly, and close slowly once the end of a word is over
    const isSung = now - lastSung() < HOLD * rate
    const isOpen = settings.gate <= -100 || now - lastLoud < HOLD * rate
    const wanted = isOpen ? (isSung ? 1 : settings.breath) : 0
    const speed = wanted > level ? opening : closing
    for (let i = 0; i < output.length; i++) {
      level += (wanted - level) * speed
      output[i] = play(start + i) * level
    }
  }

  // The grains go on from where they are
  function setWait(looks: number) {
    const longer = Math.min(64, Math.max(0, looks)) - waits
    if (!longer) return
    waits += longer
    next -= longer * HOP
    for (const grain of grains) grain.at -= longer * HOP
  }

  // --- where the pitch goes

  // The gate opens for a sound that is loud enough and lasts. The knock of a key, when typing, can be as loud as a
  // voice, but loses half of its energy or more in about 10 ms. Once open, it stays so down to 6 dB below its level.
  function listen(gate: number) {
    const { now, before } = loudness()
    const least = 10 ** (gate / 10)
    const isOpen = time() - lastLoud < HOLD * rate
    loud = now > least && now > before / 2 ? loud + 1 : 0
    if (isOpen ? now > least / 4 : loud * HOP >= LASTS * rate) lastLoud = time()
  }

  // the closest note that it may go to
  function noteFor(pitch: number, { scale, target }: Settings) {
    if (target >= 0) return target + 12 * Math.round((pitch - target) / 12)
    let closest = 0
    let distance = Infinity
    for (let note = Math.floor(pitch) - 6; note <= pitch + 7; note++) {
      if (!((scale >> (((note % 12) + 12) % 12)) & 1)) continue
      // the note it is on already has a little advantage, or it would flicker between two
      const d = Math.abs(note - pitch) - (note === goal ? 0.15 : 0)
      if (d < distance) [closest, distance] = [note, d]
    }
    return closest || pitch
  }

  // How many semitones a number of steps of the scale is from a note, an octave at most
  function stepsFrom(note: number, { scale, harmony }: Settings) {
    let left = Math.abs(Math.round(harmony))
    let moved = 0
    while (left > 0 && Math.abs(moved) < 12) {
      moved += Math.sign(harmony)
      if ((scale >> ((((Math.round(note) + moved) % 12) + 12) % 12)) & 1) left--
    }
    return moved
  }

  function adjust(settings: Settings) {
    const smooth = 1 - Math.exp(-HOP / rate / 0.01) // so that knobs don't step
    ratio += (2 ** (settings.formant / 12) - ratio) * smooth
    // Slowly up and down, never the same way twice, as singers do. Two waves that don't fit each other look random.
    const t = 2 * Math.PI * (time() / rate + seed * 5.3)
    stray = settings.loose * STRAY * (0.6 * Math.sin(0.83 * t) + 0.4 * Math.sin(2.17 * t))
    softness = 10 ** ((-SOFTER * Math.max(0, interval + transposed)) / 20)
    if (settings.gate > -100) listen(settings.gate)
    voice = ago(waits)
    // Before a note, go by its first pitch already, if that is known by now
    for (let i = waits - 1; !voice.pitch && i >= 0; i--) voice = ago(i)
    const { pitch, found, vibrato } = voice
    const starts = found && !hadPitch
    hadPitch = pitch > 0
    if (!pitch) {
      // consonants and breaths have no pitch: leave them as they are
      goal = 0
      shift *= 0.7
      bent *= 0.7
      interval *= 0.7
      transposed *= 0.7
    }
    if (!found) return
    transposed += (settings.transpose - transposed) * (starts ? 1 : smooth)
    // the vibrato doesn't count for the correction, which then can't flatten it, or take it for other notes
    bent = settings.vibrato < 0 ? 0 : vibrato * (settings.vibrato - 1)
    const middle = settings.vibrato < 0 ? pitch : pitch - vibrato
    const note = noteFor(middle, settings)
    held = note === goal ? held + HOP / rate : 0
    goal = note
    // Half of the correction is left at 0.15 semitones from the note with a flex of 1, at 0.3 with 0.5, and so on.
    // It fades instead of stopping there, so that a slide doesn't jump.
    const near = 1 / (1 + ((Math.abs(goal - middle) * settings.flex) / 0.15) ** 4)
    const wanted = (goal - middle) * settings.amount * near
    // from one note to the next, the interval moves along with the correction
    const along = starts || settings.speed <= 0 ? 1 : 1 - Math.exp((-3 * HOP) / rate / settings.speed)
    interval += (stepsFrom(goal, settings) - interval) * along
    // Up to 0.3 s on top, coming in between 0.1 and 0.4 s into the note. That is slow enough to leave a vibrato in,
    // and fast enough to follow a voice that drifts off.
    const speed = settings.speed + 0.3 * settings.humanize * Math.min(1, Math.max(0, (held - 0.1) / 0.3))
    shift += (wanted - shift) * (speed > 0 ? 1 - Math.exp((-3 * HOP) / rate / speed) : 1)
  }

  // --- the sound

  // a sample of the output, by the time of the input that is played with it
  function play(now: number) {
    const { period, pulse } = voice
    // half a grain before its pulse
    while (next - period / ratio <= now) {
      const half = period / ratio
      // too late when the grains just became longer, and starting halfway would click
      if (now - (next - half) > half * 0.05 + 1) next = now + half
      const at = next - half
      const apart = period / 2 ** ((shift + bent + interval + transposed + stray) / 12)
      // The latest pulse that is a whole number of periods after the last one, and of which the grain is there in
      // time, with room to read between samples. Faster ones would overtake the input if they didn't start earlier.
      const latest = at - 3 - 2 * Math.max(0, period - half) + period
      const mark = pulse + Math.floor((latest - pulse) / period) * period
      const grain = grains.find((g) => !g.on)
      if (grain) {
        grain.on = true
        grain.from = mark - period
        grain.at = at
        grain.half = half
        grain.ratio = ratio
        // how much of the pulse before it, coming in over the first 7 semitones up
        grain.blend = Math.min(1, Math.max(0, 2 * (period / apart - 1))) * (1 - (latest - mark) / period)
        grain.back = period
        grain.gain = Math.sqrt(apart / half) // more grains at a time would be louder
      }
      next += apart
    }
    let sum = 0
    for (const grain of grains) {
      if (!grain.on) continue
      const t = now - grain.at
      if (t >= 2 * grain.half) {
        grain.on = false
        continue
      }
      const from = grain.from + t * grain.ratio
      let x = read(from)
      if (grain.blend) x += (read(from - grain.back) - x) * grain.blend
      sum += grain.gain * 0.5 * (1 - Math.cos((Math.PI * t) / grain.half)) * x
    }
    // a higher voice is also softer: more of its lowest harmonic, and less of the others
    low += (sum - low) * SOFT
    return low + (sum - low) * softness
  }

  return { sing, goal: () => goal }
}
