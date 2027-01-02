import { byMod, defineWorklet, type Mod } from '../shared/worklet'

// A filter made of diodes, after Winterbloom's Neptune. It follows the circuit of that one, whose makers published a
// simulation of it: https://github.com/wntrblm/Neptune
// Neptune is © 2024 Winterbloom LLC, Alethea Katherine Flowers and Carson Walls, and its hardware is under CERN-OHL-P v2.
// This is code of our own.
//
// Eight diodes are in a row, with a capacitor at each of the seven points between them. The sound goes in at both ends,
// and comes out in the middle. Two more diodes clip it there. Resonance is that output on the first and the last
// capacitor. Diodes let more through the further they are pushed, so the filter bends with the level.
//
// It runs in an audio worklet (see worklet.ts), so it can't use anything from outside the function.
const SETTINGS = {
  diode: [0, 0, 1], // default, from, to
  diodefreq: [800, 10, 18000], // Hz
  diodeq: [0.5, 0, 1],
  diodesalt: [0, 0, 1],
  diodelp: [1, 0, 3], // what goes in
  diodehp: [0, 0, 3],
} as const
export type DiodeControl = keyof typeof SETTINGS
export const DIODE_CONTROLS = Object.keys(SETTINGS) as DiodeControl[]
export const diodeDefault = (control: DiodeControl) => SETTINGS[control][0]
export type DiodeParams = Record<DiodeControl, number> & {
  diodefreqby?: Mod // that is added for each sample, in Hz
  open?: number // 0 while the track is muted
}

export function createDiode(rate: number) {
  const VOLT = 0.0455 // what makes a diode let e times as much through. All in the filter is in this unit.
  const INPUT = 0.0163 / 0.3 / VOLT // at the mark of its volume knobs, if 5 V is as loud as an oscillator of Strudel, 0.3
  const GAIN = 1 + 68 / 3.9 // of the output
  const SINGS = 7.598 // from how much resonance it goes on by itself
  const MOST = 10 ** (-5.5 / 20) * GAIN
  const MARK = 0.9 // where that is on the knob. What matters most is right below it, so that gets more room.
  const CLIP = 0.56 // volts, where two diodes cut off the output, before the resonance and the salt get it
  const PITCH = 0.317 // how much lower it resonates than each step alone would
  const OUT = 1.3 // from volts
  // The salt: how far the output is from the middle, on either side, without its average. Then it is amplified, and two
  // diodes clip it too. It closes the filter where the sound is loud, and opens it where that is near the middle.
  const SALT = 1.85 // times as loud at most
  const OCTAVES = 12.6 // for each volt
  const TOP = 40000 // Hz, where the salt can push it

  const SMOOTH = 1 - Math.exp(-1 / (0.002 * rate))
  const FADE = 1 - Math.exp(-1 / (0.01 * rate))
  // How it goes on in a number of steps for each sample: the seconds of one, and what the capacitors on the way of the salt
  // let through. The salt is fast, so it needs more of them.
  const pace = (times: number) => {
    const seconds = 1 / (rate * times)
    const [average, before, amplifier, after] = [9, 18500, 10600, 23000].map(
      (hz) => 1 - Math.exp(-2 * Math.PI * hz * seconds),
    )
    return { times, seconds, average, before, amplifier, after }
  }
  const [PLAIN, SALTED] = [pace(2), pace(4)]
  const clip = (x: number) => {
    const by = Math.abs(x / CLIP)
    return by < 0.01 ? x : x / (1 + by * by * by * by * by) ** 0.2 // below that, it changes nothing
  }
  const resonance = (q: number) =>
    q < MARK ? SINGS * (1 - (1 - q / MARK) ** 1.5) : SINGS + ((MOST - SINGS) * (q - MARK)) / (1 - MARK)
  const QUIET = 0.5 // the most resonance while the track is muted, so that what rings fades out
  const limited = (x: number) => Math.min(30, Math.max(-30, x))

  const createCore = () => {
    const held = new Float64Array(7) // over each capacitor
    const v = new Float64Array(7) // at each point
    const flow = new Float64Array(7) // into each capacitor
    const pass = new Float64Array(8).fill(1) // what each diode lets through
    const rest = new Float64Array(7) // all else that `run` remembers
    rest[0] = 1
    const [diag, rhs, column, above] = [0, 0, 0, 0].map(() => new Float64Array(7))

    const step = (low: number, high: number, half: number, k: number) => {
      for (let i = 0; i < 7; i++) rhs[i] = 0
      // where it is after this step depends on itself, so get closer to it a few times
      for (let tries = 0; tries < 8; tries++) {
        // at first, only the two at the ends let something else through than after the last step
        if (tries > 0) for (let i = 1; i < 7; i++) pass[i] = Math.exp(limited(v[i - 1] - v[i]))
        pass[0] = Math.exp(limited(low - v[0]))
        pass[7] = Math.exp(limited(v[6] - low))
        for (let i = 0; i < 7; i++) {
          const on = i === 0 || i === 6 ? k * v[3] : high
          const off = v[i] - on - held[i] - half * (flow[i] + pass[i] - pass[i + 1])
          rhs[i] = -off
          diag[i] = 1 + half * (pass[i] + pass[i + 1])
          column[i] = i === 0 || i === 6 ? k : 0
        }
        // three diagonals, and the resonance, which is a column of its own
        for (let i = 0; i < 7; i++) {
          const below = i ? -half * pass[i] : 0
          const pivot = diag[i] - (i ? below * above[i - 1] : 0)
          above[i] = (-half * pass[i + 1]) / pivot
          rhs[i] = (rhs[i] - (i ? below * rhs[i - 1] : 0)) / pivot
          column[i] = (column[i] - (i ? below * column[i - 1] : 0)) / pivot
        }
        for (let i = 5; i >= 0; i--) {
          rhs[i] -= above[i] * rhs[i + 1]
          column[i] -= above[i] * column[i + 1]
        }
        const middle = rhs[3] / (1 - column[3])
        let most = 0
        for (let i = 0; i < 7; i++) {
          const by = rhs[i] + column[i] * middle
          v[i] += Math.min(2, Math.max(-2, by))
          most = Math.max(most, Math.abs(by))
        }
        if (most < 2e-3) break // what it is still off by is about the square of that
      }
      for (let i = 0; i < 8; i++) pass[i] = Math.exp(limited((i === 0 ? low : v[i - 1]) - (i === 7 ? low : v[i])))
      for (let i = 0; i < 7; i++) {
        held[i] = v[i] - (i === 0 || i === 6 ? k * v[3] : high)
        flow[i] = pass[i] - pass[i + 1]
      }
    }
    return {
      // returns volts
      run(low: number, high: number, hz: number, k: number, salt: number) {
        const { times, seconds, average, before, amplifier, after } =
          salt > 1e-6 || Math.abs(rest[4]) > 1e-6 ? SALTED : PLAIN
        let fed = rest[0]
        let mean = rest[1]
        let smooth = rest[2]
        let louder = rest[3]
        let salted = rest[4]
        const lastLow = rest[5]
        const lastHigh = rest[6]
        let sum = 0
        for (let n = 1; n <= times; n++) {
          const part = n / times
          const now = Math.min(TOP, Math.max(5, hz * 2 ** (-OCTAVES * salted)))
          step(
            lastLow + (low - lastLow) * part,
            lastHigh + (high - lastHigh) * part,
            ((2 * Math.PI * now) / PITCH) * (seconds / 2),
            k * fed,
          )
          const out = GAIN * VOLT * v[3]
          const cut = clip(out)
          fed = Math.abs(out) < 1e-3 ? 1 : cut / out
          smooth += (2 * Math.abs(cut) - smooth) * before
          mean += (smooth - mean) * average
          louder += (salt * SALT * (smooth - mean) - louder) * amplifier
          salted += (clip(louder) - salted) * after
          sum += cut
        }
        rest[0] = fed
        rest[1] = mean
        rest[2] = smooth
        rest[3] = louder
        rest[4] = salted
        rest[5] = low
        rest[6] = high
        return sum / times
      },
      all: [held, v, flow, pass, rest],
      become(other: Float64Array[]) {
        this.all.forEach((list, i) => list.set(other[i]))
      },
      clear() {
        for (const list of this.all) list.fill(0)
        pass.fill(1)
        rest[0] = 1
      },
    }
  }
  const cores = [createCore(), createCore()]
  const now = { freq: 0, q: 0, salt: 0, lp: 0, hp: 0 } // the frequency in octaves
  let last: DiodeParams | undefined // what rings out keeps its settings, such as after a fill
  let amount = 0
  let isStereo = false // until then, one filter does for both sides
  const NONE = [0]

  return function play(input: Float32Array[], output: Float32Array[], p: DiodeParams) {
    const { diodefreqby: by = NONE, open = 1 } = p
    if (p.diode > 0) last = { ...p }
    for (let i = 0; i < output[0].length; i++) {
      const left = input[0]?.[i] ?? 0
      const right = (input[1] ?? input[0])?.[i] ?? 0
      const isNew = amount === 0
      amount += (p.diode - amount) * FADE
      if (p.diode === 0 && amount < 1e-5) amount = 0 // then the sound passes as it is
      let a = left
      let b = right
      if (last && amount > 0) {
        const speed = isNew ? 1 : SMOOTH
        now.freq += (Math.log2(last.diodefreq) - now.freq) * speed
        now.q += ((open > 0.5 ? last.diodeq : Math.min(last.diodeq, QUIET)) - now.q) * speed
        now.salt += (last.diodesalt - now.salt) * speed
        now.lp += (last.diodelp - now.lp) * speed
        now.hp += (last.diodehp - now.hp) * speed
        if (!isStereo && left !== right) {
          isStereo = true
          cores[1].become(cores[0].all)
        }
        const hz = Math.min(18000, Math.max(10, 2 ** now.freq + by[by.length > 1 ? i : 0]))
        const filter = (x: number, c: number) => {
          const hiss = (Math.random() - 0.5) * 1e-5 // for it to start to sing by itself
          return OUT * cores[c].run(x * INPUT * now.lp + hiss, x * INPUT * now.hp, hz, resonance(now.q), now.salt ** 2)
        }
        a = filter(left, 0)
        b = isStereo ? filter(right, 1) : a
      } else if (!isNew) {
        cores.forEach((core) => core.clear())
        isStereo = false
      }
      output[0][i] = left + (a - left) * amount
      if (output[1]) output[1][i] = right + (b - right) * amount
    }
  }
}

export const diode = defineWorklet(
  'diode',
  [
    ...DIODE_CONTROLS.map((name) => {
      const [defaultValue, minValue, maxValue] = SETTINGS[name]
      return { name, defaultValue, minValue, maxValue }
    }),
    byMod('diodefreqby'),
    { name: 'open', defaultValue: 1, minValue: 0, maxValue: 1 },
  ],
  { createDiode },
  `createDiode(sampleRate)`,
)
