import { createContext, runInContext } from 'node:vm'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createWaves, findNote, spectrum, wavesOf } from '../../src/effects/reel-waves'
import type { Reel } from '../../src/effects/reels'

const RATE = 48000
const SIZE = 8192
const reelOf = (seconds: number, fn: (time: number) => number) => {
  const data = Float32Array.from({ length: seconds * RATE }, (_, i) => fn(i / RATE))
  return { samples: [data, data], rate: RATE }
}
const tone = (hz: number, levels: number[]) => (t: number) =>
  levels.reduce((sum, level, n) => sum + 0.3 * level * Math.sin(2 * Math.PI * hz * (n + 1) * t + n), 0)
// how strong the first partials of a wave are, next to the strongest
const partials = (wave: Float32Array, count: number) => {
  const levels = Array.from({ length: count }, (_, n) => {
    let [re, im] = [0, 0]
    wave.forEach((x, i) => {
      re += x * Math.cos((2 * Math.PI * (n + 1) * i) / wave.length)
      im += x * Math.sin((2 * Math.PI * (n + 1) * i) / wave.length)
    })
    return Math.hypot(re, im)
  })
  return levels.map((x) => x / Math.max(...levels))
}
const rms = (x: Float32Array) => Math.sqrt(x.reduce((sum, v) => sum + v * v, 0) / x.length)

describe('the waves of a reel', () => {
  it.each([
    ['a sine', [1]],
    ['a sawtooth', [1, 1 / 2, 1 / 3, 1 / 4, 1 / 5, 1 / 6, 1 / 7, 1 / 8]],
    ['a square', [1, 0, 1 / 3, 0, 1 / 5, 0, 1 / 7]],
    ['a voice, with a soft fundamental', [0.3, 0.6, 1, 0.5, 0.2, 0.1]],
  ])('find the note of %s', (_, levels) => {
    for (const hz of [65.4, 110, 220, 523.25]) {
      const levelsAt = spectrum(Float32Array.from({ length: SIZE }, (_, i) => tone(hz, levels)(i / RATE)))
      const found = (findNote(levelsAt, (45 / RATE) * SIZE, (1200 / RATE) * SIZE) * RATE) / SIZE
      expect(Math.abs(12 * Math.log2(found / hz)), `${hz}`).toBeLessThan(1)
    }
  })

  it('have the partials of each moment, whatever its note, and are all as loud', async () => {
    const [dark, bright] = [
      [1, 0.2],
      [0.2, 0.4, 1, 0.4],
    ]
    const reel = reelOf(4, (t) => (t < 2 ? tone(110, dark)(t) : 0.1 * tone(165, bright)(t)))
    const waves = await wavesOf(reel, 0, 4 * RATE)
    expect(waves).toHaveLength(128)
    partials(waves[20], 4).forEach((x, i) => expect(x).toBeCloseTo(dark[i] ?? 0, 1))
    partials(waves[110], 4).forEach((x, i) => expect(x).toBeCloseTo(bright[i], 1))
    for (const wave of waves) expect(rms(wave)).toBeCloseTo(0.4, 2)
  })

  it('stay on the last sound in a silence, and start with the first', async () => {
    const reel = reelOf(3, (t) => (t > 1 && t < 2 ? tone(220, [1, 0.5])(t) : 0))
    const waves = await wavesOf(reel, 0, 3 * RATE)
    for (const i of [0, 64, 127]) expect(partials(waves[i], 2)[1]).toBeCloseTo(0.5, 1)
  })

  it('come from one splice, however short, and are silent for an empty reel', async () => {
    const reel = reelOf(1, (t) => (t < 0.5 ? tone(220, [1])(t) : tone(220, [0.2, 1])(t)))
    const waves = await wavesOf(reel, 0.5 * RATE, 0.6 * RATE)
    expect(partials(waves[0], 2)[0]).toBeLessThan(0.4)
    expect(waves.flatMap((wave) => [...wave]).every(Number.isFinite)).toBe(true)
    const empty = await wavesOf(
      reelOf(1, () => 0),
      0,
      RATE,
    )
    expect(Math.max(...empty.map(rms))).toBe(0)
  })
})

describe('the waves that the synth of Strudel has of a reel', () => {
  let files: Blob[]
  const newContext = () => {
    const thread = createContext({ processors: {} })
    runInContext(
      `class AudioWorkletProcessor { port = { postMessage: () => tell() } }
       const registerProcessor = (name, processor) => void (processors[name] = processor)`,
      thread,
    )
    const addModule = async (url: string) => void runInContext(await files[+url].text(), thread)
    const kept: Record<string, [Float32Array]> = runInContext('({})', thread)
    return { currentTime: 0, audioWorklet: { addModule }, thread, kept }
  }
  let context: ReturnType<typeof newContext>
  let reel: Reel
  let waves: ReturnType<typeof createWaves>
  let played: { key: string; second: number }[] // what it is for the synth, and how strong its second partial is
  const play = async (n = 0) => {
    await waves.triggerFor('pads')(1, { note: 'c4', n }, () => {}, 1)
    return played.at(-1)!
  }

  beforeEach(() => {
    files = []
    played = []
    context = newContext()
    waves = createWaves(async () => reel)
    vi.stubGlobal('URL', { createObjectURL: (file: Blob) => `${files.push(file) - 1}`, revokeObjectURL() {} })
    vi.stubGlobal('getSuperdoughAudioController', () => ({ audioContext: context }))
    vi.stubGlobal(
      'AudioWorkletNode',
      class {
        port = { onmessage: () => {}, postMessage() {}, close() {} }
        constructor({ thread }: typeof context, name: string, options: object) {
          const Processor = thread.processors[name]
          if (!Processor) throw new Error(`no ${name}`)
          const start = () => {
            thread.tell = () => this.port.onmessage()
            new Processor(options)
          }
          setTimeout(start, 5) // the audio thread gets to it later
        }
      },
    )
    // it keeps the first ones that it gets for an address
    vi.stubGlobal('onTriggerSynth', async (...[, , , [url], , length]: Parameters<typeof onTriggerSynth & {}>) => {
      const key = `${url},${length}`
      const [first] = (context.kept[key] ??= [new Float32Array(length)])
      played.push({ key, second: partials(first, 2)[1] })
    })
  })
  afterEach(() => vi.unstubAllGlobals())

  it('are the newest, in the place of those before, as it never forgets any', async () => {
    reel = reelOf(1, tone(220, [1]))
    const { key, second } = await play()
    expect(second).toBeCloseTo(0, 1)
    reel = reelOf(1, tone(220, [1, 1]))
    await waves.refresh('pads')
    expect(await play()).toEqual({ key, second: expect.closeTo(1, 1) })
    context = newContext() // as an export does
    expect(await play()).toEqual({ key, second: expect.closeTo(1, 1) })
    waves.forget('pads')
    reel = reelOf(1, tone(220, [1, 0.5])) // another one with that name
    expect(await play()).toEqual({ key, second: expect.closeTo(0.5, 1) })
  })

  it('are others for each splice', async () => {
    reel = { ...reelOf(2, (t) => tone(220, t < 1 ? [1] : [1, 1])(t)), markers: [0.5] }
    const [first, second] = [await play(1), await play(2)]
    expect([first.second, second.second]).toEqual([expect.closeTo(0, 1), expect.closeTo(1, 1)])
    expect(first.key).not.toBe(second.key)
    expect(await play(1)).toEqual(first)
  })
})
