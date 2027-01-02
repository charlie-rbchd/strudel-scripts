import { isControls } from '../shared/controls'
import { wav } from '../shared/files'
import * as strudel from '../shared/strudel'
import { defineModule } from '../shared/worklet'
import type { Reel } from './reels'

// Reels as wavetables, which Strudel's own synth plays: each moment of one becomes a wave with the partials it has there.
// The control `wt` goes from the start to the end.

const MOMENTS = 128
const LENGTH = 1024 // samples of a wave
const WINDOW = 8192 // samples of the reel that a moment is made of
const PARTIALS = 64 // more would fold back as noise in higher notes
const LEVEL = 0.4 // about that of Strudel's sawtooth
// Both of the loudest moment. In a silence, it stays on the last one that was loud, as where a sound starts or ends isn't
// clear.
const [SILENCE, LOUD] = [0.02, 0.7]
const [LOWEST, HIGHEST] = [45, 1200] // Hz, for the note that is found in it

// how strong each frequency is, in steps of rate / WINDOW
export function spectrum(samples: Float32Array) {
  const size = samples.length // a power of 2
  const [re, im] = [new Float64Array(size), new Float64Array(size)]
  for (let i = 0, j = 0; i < size; i++) {
    re[j] = samples[i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size))
    let bit = size >> 1
    for (; j & bit; bit >>= 1) j ^= bit
    j ^= bit
  }
  for (let half = 1; half < size; half *= 2) {
    const [stepRe, stepIm] = [Math.cos(Math.PI / half), -Math.sin(Math.PI / half)]
    for (let from = 0; from < size; from += 2 * half) {
      let [c, s] = [1, 0]
      for (let i = from; i < from + half; i++) {
        const [a, b] = [re[i + half] * c - im[i + half] * s, re[i + half] * s + im[i + half] * c]
        re[i + half] = re[i] - a
        im[i + half] = im[i] - b
        re[i] += a
        im[i] += b
        ;[c, s] = [c * stepRe - s * stepIm, c * stepIm + s * stepRe]
      }
    }
  }
  return Float64Array.from({ length: size / 2 }, (_, i) => (4 * Math.hypot(re[i], im[i])) / size)
}

// The note in it, in steps of the spectrum: the one whose partials are the loudest, where low ones count for more
export function findNote(levels: Float64Array, from: number, to: number) {
  const soft = levels.map((x) => Math.sqrt(x)) // or a single loud partial would decide it
  let [best, most] = [from, -1]
  for (let note = from; note < to; note *= 2 ** (1 / 48)) {
    let sum = 0
    for (let n = 1; n <= 12 && n * note < levels.length - 2; n++) {
      const at = Math.round(n * note)
      sum += 0.84 ** (n - 1) * Math.max(soft[at - 1], soft[at], soft[at + 1])
    }
    if (sum > most) [best, most] = [note, sum]
  }
  // its partials are where the peaks are, and the higher ones tell it more exactly
  let [sum, weight] = [0, 0]
  for (let n = 1; n <= 12 && n * best < levels.length - 4; n++) {
    let at = Math.round(n * best)
    for (let near = at - 2; near <= at + 2; near++) if (near > 0 && levels[near] > levels[at]) at = near
    const [a, b, c] = [levels[at - 1], levels[at], levels[at + 1]]
    if (!(b > a && b >= c)) continue
    sum += (n * b * (at + (0.5 * (a - c)) / (a - 2 * b + c))) / n
    weight += n * b
  }
  return weight ? sum / weight : best
}

// how strong each partial of the note is, with what lies between them
export function partialsOf(levels: Float64Array, note: number) {
  return Array.from({ length: PARTIALS }, (_, i) => {
    let sum = 0
    const to = Math.min(levels.length, (i + 1.5) * note)
    for (let at = Math.max(1, Math.ceil((i + 0.5) * note)); at < to; at++) sum += levels[at] ** 2
    return Math.sqrt(sum)
  })
}

// Every partial starts at the same place in each wave, so that they don't cancel out from one to the next. These places
// keep a wave from having high peaks.
const PHASES = Array.from({ length: PARTIALS }, (_, i) => (-Math.PI * i * (i + 1)) / PARTIALS)
const SINES = Float64Array.from({ length: LENGTH }, (_, i) => Math.sin((2 * Math.PI * i) / LENGTH))
const waveOf = (partials: number[]) => {
  const wave = new Float32Array(LENGTH)
  const all = Math.sqrt(partials.reduce((sum, x) => sum + (x * x) / 2, 0))
  partials.forEach((level, n) => {
    const phase = Math.round((PHASES[n] / (2 * Math.PI)) * LENGTH) + LENGTH * PARTIALS
    for (let i = 0; i < LENGTH; i++) wave[i] += ((level * LEVEL) / all) * SINES[((n + 1) * i + phase) % LENGTH]
  })
  return wave
}

// The waves from one place in it to another, in samples. A bit at a time, as this takes a while.
export async function wavesOf({ samples: [left, right], rate }: Reel, from: number, to: number) {
  const step = rate / WINDOW
  const size = to - from
  const moments: { partials: number[]; level: number }[] = []
  for (let i = 0; i < MOMENTS; i++) {
    if (i % 8 === 7) await new Promise((resolve) => setTimeout(resolve))
    const start = from + Math.round((i / (MOMENTS - 1)) * Math.max(0, size - WINDOW))
    const part = Float32Array.from({ length: WINDOW }, (_, j) => {
      const at = from + ((start - from + j) % size)
      return (left[at] + right[at]) / 2
    })
    const levels = spectrum(part)
    const partials = partialsOf(levels, findNote(levels, LOWEST / step, HIGHEST / step))
    moments.push({ partials, level: Math.hypot(...partials) })
  }
  const loudest = Math.max(...moments.map(({ level }) => level))
  const isLoud = ({ level }: { level: number }) => level > LOUD * loudest
  let loud = moments.find(isLoud)
  return moments.map((moment) => {
    if (isLoud(moment)) loud = moment
    const heard = moment.level > SILENCE * loudest ? moment : loud
    return heard ? waveOf(heard.partials) : new Float32Array(LENGTH)
  })
}

// Strudel's synth never forgets waves, which the audio thread has in an object by their address. So those of a loop that
// goes on changing would fill the memory. Instead they keep the address that they had at first, and the newest are where
// that object finds what it doesn't have itself.
const shelf = defineModule(
  'reel-waves',
  `register(NAME, class extends AudioWorkletProcessor {
  constructor({ processorOptions: { key, waves } }) {
    super()
    if (waves) Object.defineProperty(Object.prototype, key, { value: waves, configurable: true })
    this.port.postMessage(0)
  }
  process() {
    return false
  }
})`,
)
interface Waves {
  url: string
  waves: Float32Array[]
  there: WeakMap<BaseAudioContext, Promise<void>> // once its audio thread has them
}

const put = async (context: BaseAudioContext, { url, waves }: Waves) => {
  await shelf.prepare(context)
  const key = `${url},${LENGTH}` // as Strudel's synth has it
  const { port } = new AudioWorkletNode(context, shelf.name, { processorOptions: { key, waves } })
  await new Promise((resolve) => (port.onmessage = resolve))
  port.close()
}

export function createWaves(load: (name: string) => Promise<Reel | undefined>) {
  const made = new Map<string, Map<number, Promise<Waves | undefined>>>() // by reel and splice, for those that were played
  const urls = new Map<string, string>() // the same
  const make = async (name: string, n: number) => {
    const reel = await load(name)
    if (!reel) return
    const size = reel.samples[0].length
    const edges = [0, ...(reel.markers ?? []).map((x) => Math.round(x * size)), size]
    const count = edges.length > 2 ? edges.length : 1 // all of it, and its splices
    const splice = ((n % count) + count) % count
    const waves = await wavesOf(reel, splice ? edges[splice - 1] : 0, splice ? edges[splice] : size)
    const key = `${splice} ${name}`
    if (!urls.has(key)) urls.set(key, URL.createObjectURL(wav(waves as BlobPart[], { channels: 1, rate: 48000 })))
    return { url: urls.get(key)!, waves, there: new WeakMap() }
  }
  return {
    triggerFor:
      (name: string): Strudel.SoundTrigger =>
      async (time, value, onended = () => {}, cps) => {
        const v = isControls(value) ? value : {}
        const n = Math.round(Number(v.n) || 0)
        if (!made.has(name)) made.set(name, new Map())
        const splices = made.get(name)!
        if (!splices.has(n)) splices.set(n, make(name, n))
        const waves = await splices.get(n)!
        const context = strudel.audioController()?.audioContext
        if (!waves || !context) return
        if (!waves.there.has(context)) waves.there.set(context, put(context, waves))
        await waves.there.get(context)
        // Strudel leaves out a note whose sound isn't there in time, as it does with samples
        if (context.currentTime > time) return
        return globalThis.onTriggerSynth?.(time, { ...v, n: 0 }, onended, [waves.url], cps, LENGTH)
      },
    // it was saved: what plays goes on with those before until the new ones are there
    async refresh(name: string) {
      const splices = made.get(name)
      if (!splices) return
      for (const n of [...splices.keys()]) {
        const waves = await make(name, n)
        if (waves) splices.set(n, Promise.resolve(waves))
      }
    },
    forget: (name: string) => void made.delete(name),
  }
}
