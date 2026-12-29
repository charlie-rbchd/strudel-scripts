import { defineWorklet } from '../shared/worklet'
import { createLimiter } from './grain-parts'

// Echoes that feed each other through a filter, from a few of them to a room, and wear out each time around. After
// the delays of Make Noise's Bruxa and Strega, and Plexiphon, by ear: how those work isn't published.
//
// Four delays go around. They only repeat themselves at first, and go into each other as it gets denser. Then four
// more join them, and the echoes are smeared as well, until none can be told apart.
//
// It runs in an audio worklet (see worklet.ts), so it can't use anything from outside the function.
const SETTINGS = {
  haze: [0, 0, 1], // default, from, to
  hazedensity: [0.3, 0, 1],
  hazetime: [0.1875, 0, 8], // cycles
  hazewidth: [0, 0, 1],
  hazedecay: [0.5, 0, 1],
  hazefilter: [0.4, 0, 1],
  hazeq: [0, 0, 1],
  hazedegrade: [0.2, 0, 1],
  hazeself: [0, 0, 1],
} as const
export type HazeControl = keyof typeof SETTINGS
export const HAZE_CONTROLS = Object.keys(SETTINGS) as HazeControl[]
export const hazeDefault = (control: HazeControl) => SETTINGS[control][0]
export type HazeParams = Record<HazeControl, number> & {
  cycle: number // seconds
  open: number // 0 while the track is muted
}

interface Parts {
  createLimiter: typeof createLimiter
}
export function createHaze(rate: number, parts: Parts) {
  const LONGEST = 5 // seconds
  const SIZE = 2 ** Math.ceil(Math.log2(LONGEST * rate + 8))
  const SMOOTH = 1 - Math.exp(-1 / (0.03 * rate))
  const MOVE = 1 - Math.exp(-1 / (0.25 * rate)) // the time follows as a tape does
  const FASTEST = 0.8 // how much faster or slower that can play it
  const QUIET = 1e-5
  const FILTER = 1 - Math.exp(-1 / (0.12 * rate)) // glides, so that a note with another setting doesn't jump
  const pole = (hz: number) => 1 - Math.exp((-2 * Math.PI * Math.min(hz, 0.45 * rate)) / rate)

  // How long each is, next to the time: in rhythm for echoes, and without a common rhythm for a room. Then what part of
  // that smears it, and how much of the sound goes into it when there are only echoes: these are left and right.
  const LINES = [
    { echo: 1, room: 1.03, smear: [0.13, 0.083], first: [1, 0] },
    { echo: 1, room: 0.87, smear: [0.17, 0.071], first: [0, 1] },
    { echo: 0.75, room: 0.71, smear: [0.19, 0.097], first: [0, 0] },
    { echo: 0.5, room: 0.59, smear: [0.23, 0.109], first: [0, 0] },
    // only in a room, which needs many for it not to sound like metal
    { echo: 0.93, room: 0.93, smear: [0.149, 0.061], first: [0, 0] },
    { echo: 0.79, room: 0.79, smear: [0.181, 0.079], first: [0, 0] },
    { echo: 0.65, room: 0.65, smear: [0.211, 0.089], first: [0, 0] },
    { echo: 0.49, room: 0.49, smear: [0.241, 0.103], first: [0, 0] },
  ].map((line) => ({
    ...line,
    data: new Float32Array(SIZE),
    smears: line.smear.map(() => new Float32Array(SIZE / 4)),
    keep: 0, // what is left of it after each time around
    step: 0, // of that, for each sample
    sway: 0, // samples, how far its length is off
    swayStep: 0,
    out: 0,
    dull: 0,
    duller: 0,
    low: 0,
    noise: 0,
    filter: [0, 0],
    clock: 0, // from 0 to 1, until the next sample of the chip
    held: 0,
  }))
  const limit = parts.createLimiter(1 / (4 * rate), 0.9)
  let head = 0
  // `delay` in samples, from 1
  const read = (data: Float32Array, delay: number) => {
    const mask = data.length - 1
    const place = head - delay + data.length
    const whole = Math.floor(place)
    const [a, b] = [data[whole & mask], data[(whole + 1) & mask]]
    return a + (b - a) * (place - whole)
  }

  let last: HazeParams | undefined
  let [amount, density] = [0, 0]
  const times = [0, 0] // samples, left and right
  // What the density sets, which moves in a straight line over each block, or it would scratch: how far the echoes turn
  // into each other, how much they are smeared, how much of the other two there is, how much goes in, and how far it is
  // from echoes to a room.
  const mix = { cos: 1, sin: 0, smear: 0, enter: 0, fresh: 1, blend: 0, wideCos: 1, wideSin: 0 }
  const names = Object.keys(mix) as (keyof typeof mix)[]
  const steps = { ...mix }
  let [sway, still] = [0, Infinity]
  // How loud the echoes are, and have been lately, and what they made of that in the last block
  let [loud, usual, heard] = [0, 0, 0]
  let makeup = 1
  let [filter, q] = [0, 0]
  let silent = Infinity // samples since something came in
  let floor = 0 // whether there is noise, from 0 to 1
  let empty = 0 // samples since the four others were last there
  const now = LINES.map(() => 0)
  const turnPair = (a: number, b: number, cos: number, sin: number) => {
    const x = now[a]
    now[a] = cos * x - sin * now[b]
    now[b] = sin * x + cos * now[b]
  }

  return function play(input: Float32Array[], output: Float32Array[], p: HazeParams) {
    const isNew = !last
    // what rings out keeps its settings, such as after a fill
    if (!last || p.haze > 0) last = { ...p }
    const { hazedensity, hazetime, hazedegrade, hazeself } = last
    let seconds = Math.max(0.004, hazetime * p.cycle)
    while (seconds * 1.03 > LONGEST) seconds /= 2 // stays in rhythm
    // the right stays on the beat, and the left gets up to twice as fast
    const faster = 1 - last.hazewidth / 2
    // Echoes that get louder than usual make the time longer and open the filter, and softer ones the other way around.
    // That changes how they add up, so it goes on by itself. It goes by what is usual, so that the time stays around
    // where it is set.
    const size = output[0].length
    const follow = (seconds: number) => 1 - Math.exp(-size / (seconds * rate))
    loud += (Math.sqrt(heard / size) - loud) * follow(0.04)
    usual += (loud - usual) * follow(1.5)
    heard = 0
    const push = hazeself > 0 ? hazeself * Math.tanh((2 * (loud - usual)) / (usual + 0.002)) : 0
    const wanted = [faster, 1].map((x) => seconds * rate * x * (1 + 0.1 * hazeself * push))
    if (isNew) amount = p.haze
    if (isNew || still > SIZE) {
      wanted.forEach((x, i) => (times[i] = x)) // nothing to bend
      density = hazedensity
      ;[filter, q] = [last.hazefilter, last.hazeq]
    }

    // It can go on forever, but not without the sound
    const most = p.haze > 0 && p.open > 0 ? 1 : 0.85
    const around = 1.06 * Math.min(most, last.hazedecay) ** 0.8
    const time = times[1]
    const block = 1 - (1 - SMOOTH) ** size
    // open is in the middle, and it stays on its side of that
    const opened = last.hazefilter + (last.hazefilter > 0.5 ? -0.2 : 0.2) * push
    const target = last.hazefilter > 0.5 ? Math.min(1, Math.max(0.5, opened)) : Math.min(0.5, Math.max(0, opened))
    filter += (target - filter) * (1 - (1 - FILTER) ** size)
    q += ((most < 1 ? 0 : last.hazeq) - q) * block // which could whistle forever as well
    // A cheap delay chip has a small memory, which it stretches to get to a longer time: that takes the highs, and adds
    // noise.
    const memory = Math.min(14000, 1100 / (time / rate)) // Hz
    const top = 18000 * (memory / 18000) ** (0.8 * hazedegrade)
    const [highs, lows] = [pole(top), pole(10)] // low enough to leave the bass, which loses this each time around
    // After the chip comes the filter, and what you hear comes out of that. From dark to thin, with everything in the
    // middle: a low-pass that closes below it, and a high-pass above it. The low-pass starts from what the chip leaves,
    // or a part of its way would do nothing.
    const isHigh = filter > 0.5
    const open = Math.min(12000, 1.2 * top)
    // Near the bottom it closes for good, and with it the resonance, so that nothing is left to go around.
    const closing = Math.max(0, 1 - filter / 0.2)
    const cutoff = isHigh
      ? 35 * (2500 / 35) ** (2 * filter - 1)
      : open * (250 / open) ** (1 - 2 * filter) * 0.03 ** closing
    const depth = Math.min(1, Math.abs(filter - 0.5) / 0.03)
    const tune = Math.tan((Math.PI * Math.min(cutoff, 0.4 * rate)) / rate)
    const kept = 1 / (1 + (cutoff / top) ** 2) // of the cutoff, by the chip
    // The chip takes a sample this often, and holds it until the next. That adds tones that aren't in the sound.
    // Only a delay that is quite worn does. Before that, it gets warmer.
    const dirt = Math.max(0, (hazedegrade - 0.35) / 0.65)
    const chip = Math.min(1, (Math.min(rate, 1.8 * memory) / rate) ** dirt)
    const hiss = 0.006 * dirt * dirt * Math.min(5, Math.max(0.2, time / (0.4 * rate))) // more for a longer time
    const isDrone = around >= 1
    const grit = 0.2 * dirt * dirt * Math.min(1, 0.3 + time / rate)
    // It saturates twice, and what is soft as it was before: on the way into the chip, where one side of the wave gives in
    // sooner, which is warmer, and after the noise, so that this sticks to the sound.
    const drive = 1 + 4 * hazedegrade
    const lean = 0.5 * Math.min(1, 1.6 * hazedegrade)
    const [leans, steep] = [Math.tanh(lean), 1 / (drive * (1 - Math.tanh(lean) ** 2))]
    const press = 1 + 3 * hazedegrade
    // The longer it goes on, the more adds up. This makes up for a part of that: with all of it, short notes would get
    // too soft, and a drone would take too long to grow.
    const level = Math.max(0.12, 1 - around * around) ** 0.35

    density += (hazedensity - density) * block
    const room = Math.min(1, Math.max(0, (density - 0.35) / 0.5))
    const blend = room * room * (3 - 2 * room)
    const turn = (Math.PI / 4) * Math.min(1, density * 1.5) // from each for itself, to all into all
    const more = Math.min(1, density * 2.5)
    const next = {
      cos: Math.cos(turn),
      sin: Math.sin(turn),
      smear: 0.65 * blend,
      enter: more,
      fresh: level / Math.sqrt(1 + more * more + 2 * blend * blend),
      blend,
      wideCos: Math.cos((Math.PI / 4) * blend),
      wideSin: Math.sin((Math.PI / 4) * blend),
    }
    if (isNew) Object.assign(mix, next)
    for (const name of names) steps[name] = (next[name] - mix[name]) / size
    // a room spreads a note over time, so that it sounds softer, unless it is small. Notes that
    // follow each other add up in it, so this is halfway. What saturates sooner stays softer too
    const fuller = (1 + (0.6 * blend * time) / (time + 0.04 * rate)) * drive ** 0.25
    if (isNew) makeup = fuller
    sway += (0.7 * size) / rate
    // the four others are there when it is a room, or was at the start of this block
    const count = blend > 0 || mix.blend > 1e-9 ? 8 : 4
    LINES.forEach((line, n) => {
      const keep = around ** ((line.echo + (line.room - line.echo) * blend) * (n % 2 ? 1 : faster))
      if (isNew) line.keep = keep
      line.step = (keep - line.keep) / size
      // the clock of a cheap delay isn't quite even, and a room that stands still would ring
      const off =
        (0.0012 * hazedegrade * times[n % 2] + 7 * blend) * Math.sin(2 * Math.PI * (sway * (1 + 0.13 * n) + n / 4))
      line.swayStep = (off - line.sway) / size
    })

    const ring = 0.8 + 0.17 * q + 0.35 * q ** 8
    // How much the filter of each damps its resonance. With all of hazeq, that is as little as it takes for `ring` to be
    // left there after a time around: above 1, it whistles.
    const damps = LINES.map(({ keep }) => {
      const least = Math.min(Math.SQRT2, Math.max(0.15, (keep * kept) / ring))
      return Math.SQRT2 * (least / Math.SQRT2) ** Math.sqrt(q * (1 - closing))
    })
    const tame = 25 * q // and more so where the resonance is loud, or it would drown the rest

    for (let i = 0; i < output[0].length; i++) {
      amount += (p.haze - amount) * SMOOTH
      if (p.haze === 0 && amount < 1e-5) amount = 0 // then the sound passes as it is
      const left = input[0]?.[i] ?? 0
      const right = (input[1] ?? input[0])?.[i] ?? 0
      // what goes in follows the amount, rather than what comes out, so that it rings out when you turn it off
      const send = amount * (2 - amount)
      const isHeard = Math.max(Math.abs(left), Math.abs(right)) * send > QUIET
      still = isHeard ? 0 : still + 1
      silent = isHeard ? 0 : silent + 1
      let [wetLeft, wetRight] = [0, 0]
      for (const name of names) mix[name] += steps[name]
      for (const line of LINES) {
        line.keep += line.step
        line.sway += line.swayStep
      }
      if (still <= SIZE) {
        const { cos, sin, smear, enter, fresh, blend, wideCos, wideSin } = mix
        for (let side = 0; side < 2; side++)
          times[side] += Math.min(FASTEST, Math.max(-FASTEST, (wanted[side] - times[side]) * MOVE))
        // for as long as there is something to hide it, or it would never end
        const hides = most === 1 && (isDrone || silent < rate / 2)
        floor += ((hides ? 1 : 0) - floor) * (2 / rate)
        for (let n = 0; n < count; n++) {
          const line = LINES[n]
          const time = times[n % 2]
          const whole = time * line.echo
          const part = whole * (line.smear[0] + line.smear[1])
          // from one length to the other without passing by those in between, which would bend the pitch
          let x = blend < 1 ? read(line.data, Math.max(1, whole + line.sway - part)) : 0
          if (blend > 0) x += (read(line.data, Math.max(1, time * line.room + line.sway - part)) - x) * blend
          for (let k = 0; k < 2; k++) {
            const data = line.smears[k]
            const before = read(data, Math.max(1, whole * line.smear[k]))
            const into = x - smear * before
            data[head & (data.length - 1)] = into
            x = before + smear * into
          }
          line.dull += (x - line.dull) * highs
          line.duller += (line.dull - line.duller) * highs
          line.low += (line.duller - line.low) * lows
          let y = line.duller - line.low
          if (chip < 1) {
            line.clock += chip
            if (line.clock >= 1) {
              line.clock -= 1
              line.held = y
            }
            y = line.held
          }
          if (grit > 0) {
            line.noise += (2 * Math.random() - 1 - line.noise) * 0.4
            y += (y * grit * 4 + hiss * floor) * line.noise
          }
          if (hazedegrade > 0) y = Math.tanh(y * press) / press
          const { filter } = line
          const damp = Math.min(2, damps[n] + tame * filter[0] * filter[0])
          const band = (filter[0] + tune * (y - filter[1])) / (1 + tune * (tune + damp))
          const low = filter[1] + tune * band
          filter[0] = 2 * band - filter[0]
          filter[1] = 2 * low - filter[1]
          y += ((isHigh ? y - damp * band - low : low) - y) * depth
          line.out = y
          now[n] = y * line.keep
        }
        // turns them into each other, without making it any louder
        for (let n = 0; n < count; n += 4) {
          turnPair(n, n + 1, cos, sin)
          turnPair(n + 2, n + 3, cos, sin)
          turnPair(n, n + 2, cos, sin)
          turnPair(n + 1, n + 3, cos, sin)
        }
        if (count > 4) for (let n = 0; n < 4; n++) turnPair(n, n + 4, wideCos, wideSin)
        let loudest = 0
        empty = count > 4 ? 0 : empty + 1
        for (let n = 0; n < (empty > SIZE ? 4 : 8); n++) {
          const line = LINES[n]
          const { first, data, smears } = line
          if (n >= count) {
            // nothing old may be left for when they come back
            line.dull = line.duller = line.low = line.held = line.filter[0] = line.filter[1] = 0
            data[head & (SIZE - 1)] = 0
            for (const old of smears) old[head & (old.length - 1)] = 0
            continue
          }
          const side = n % 2 ? right : left
          const x = now[n] + side * (n > 3 ? blend : first[n % 2] || enter) * send * fresh
          data[head & (SIZE - 1)] = (Math.tanh(x * drive + lean) - leans) * steep
          loudest = Math.max(loudest, Math.abs(now[n]))
        }
        if (loudest > QUIET) still = 0
        head = (head + 1) & (SIZE - 1)
        makeup += (fuller - makeup) * SMOOTH
        wetLeft = (LINES[0].out + LINES[2].out * enter + (LINES[4].out + LINES[6].out) * blend) * makeup
        wetRight = (LINES[1].out + LINES[3].out * enter + (LINES[5].out + LINES[7].out) * blend) * makeup
        const down = limit(wetLeft, wetRight)
        wetLeft *= down
        wetRight *= down
        heard += (wetLeft * wetLeft + wetRight * wetRight) / 2
      }
      const dry = (1 - amount) * (1 + amount)
      output[0][i] = left * dry + wetLeft
      if (output[1]) output[1][i] = right * dry + wetRight
    }
  }
}

export const haze = defineWorklet(
  'haze',
  [
    ...HAZE_CONTROLS.map((name) => {
      const [defaultValue, minValue, maxValue] = SETTINGS[name]
      return { name, defaultValue, minValue, maxValue }
    }),
    { name: 'cycle', defaultValue: 1, minValue: 0.01, maxValue: 1000 },
    { name: 'open', defaultValue: 1, minValue: 0, maxValue: 1 },
  ],
  { createLimiter, createHaze },
  `createHaze(sampleRate, { createLimiter })`,
)
