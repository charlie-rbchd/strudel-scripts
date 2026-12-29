import type { FeatureContext } from '../feature'
import { isControls, type Controls } from '../shared/controls'
import { defineWorklet } from '../shared/worklet'

// lpg(ring): a low-pass gate on each note, after Buchla's. A hit opens it at once, and then its level and its brightness
// close together. In the real ones, a light shines on something that lets the sound through for as long as it remembers
// the light. It has a fast part, which every hit fills, and a slow one that fills up over several hits. So notes that
// come fast get brighter and ring longer.

export interface Opening {
  start: number // the audio time
  rest: number // how far open it still is from the note before. All of these go from 0 to 1.
  fast: number // the two parts right after the hit
  slow: number
  seconds: number // until the slow part is down to 37%. The fast one takes a quarter.
}

const FAST = 0.5 // how much of it is the fast part
const FILLED = 0.35 // how much of the slow part one hit fills
export const SPEED = 4 // of the fast part, compared with the slow one

// how long a note rings, in seconds, until it is about 60 dB quieter
export const ringOf = (lpg: number) => 0.1 * 2 ** (5.5 * Math.min(1, Math.max(0, lpg || 0)))
export const openOf = ({ fast, slow }: Pick<Opening, 'fast' | 'slow'>) => FAST * fast + (1 - FAST) * slow

// Remembers the last hits of each orbit, as notes are sounds of their own in Strudel
export function createMemory() {
  const REMEMBERED = 8 // more than one, since layers of a pattern can be planned out of order
  const orbits = new Map<unknown, Opening[]>()
  return (orbit: unknown, start: number, lpg: number, velocity: number): Opening => {
    let hits = orbits.get(orbit) ?? []
    if ((hits.at(-1)?.start ?? 0) > start + 10) hits = [] // of an audio context that is gone
    orbits.set(orbit, hits)
    const last = hits.filter((hit) => hit.start < start - 0.001).at(-1) // not another note of the same chord
    const fade = (speed: number) => (last ? Math.exp((-(start - last.start) * speed) / last.seconds) : 0)
    const left = { fast: (last?.fast ?? 0) * fade(SPEED), slow: (last?.slow ?? 0) * fade(1) }
    const hit = Math.min(1, Math.max(0, velocity))
    const opening = {
      start,
      rest: openOf(left),
      fast: Math.max(left.fast, hit),
      slow: left.slow + Math.max(0, hit - left.slow) * FILLED,
      seconds: (ringOf(lpg) / 3.8) * (0.5 + 0.5 * hit), // soft ones are shorter
    }
    hits.push(opening)
    hits.sort((a, b) => a.start - b.start)
    if (hits.length > REMEMBERED) hits.shift()
    return opening
  }
}

// It runs in an audio worklet (see worklet.ts), so it can't use anything from outside the function
export function createGate(
  rate: number,
  { start, rest, fast, slow, seconds, share, speed }: Opening & { share: number; speed: number },
) {
  const RISE = 0.0015 // seconds, time constant
  const STEP = 16 // samples between two looks at where the filter should be
  const peak = share * fast + (1 - share) * slow || 1
  const [fade, fadeFast] = [Math.exp(-1 / (seconds * rate)), Math.exp(-speed / (seconds * rate))]
  const rise = 1 - Math.exp(-1 / (RISE * rate))
  const first = Math.round(start * rate)
  let open = rest
  let smooth = 0 // of the filter
  const a = [0, 0]
  const b = [0, 0]
  return (input: Float32Array[], output: Float32Array[], _: unknown, frame: number) => {
    for (let i = 0; i < output[0].length; i++) {
      if (frame + i >= first) {
        const target = share * fast + (1 - share) * slow
        fast *= fadeFast
        slow *= fade
        open = target > open ? open + (target - open) * rise : target
      }
      if (i % STEP === 0) {
        // from 80 Hz to 20 kHz
        smooth = 1 - Math.exp((-2 * Math.PI * Math.min(0.45 * rate, 80 * 2 ** (8 * open ** 0.5))) / rate)
      }
      // the hits themselves are as loud as the notes are, so that only what makes them brighter adds up
      const level = Math.min(1, open / peak) ** 1.2
      for (let c = 0; c < output.length; c++) {
        const x = input[c]?.[i] ?? input[0]?.[i] ?? 0
        a[c] += (x - a[c]) * smooth
        b[c] += (a[c] - b[c]) * smooth
        output[c][i] = b[c] * level
      }
    }
  }
}

export const gate = defineWorklet('low-pass-gate', [], { createGate }, 'createGate(sampleRate, options)')

export function installLowPassGate(rt: FeatureContext) {
  const loaded = new WeakSet<BaseAudioContext>()
  const isReady = (context: BaseAudioContext) => {
    if (!loaded.has(context))
      gate.prepare(context).then(
        () => loaded.add(context),
        (err) => console.warn('synths:', err),
      )
    return loaded.has(context)
  }
  globalThis.registerControl!('lpg')
  const { lpg: control } = Pattern.prototype
  // The gate can only close on a sound that is still there. So the note itself stays as it is until it is closed, unless
  // the code says otherwise.
  Pattern.prototype.lpg = function (ring: unknown) {
    return control
      .call(this, ring)
      .withValue((v) =>
        isControls(v) && v.lpg !== undefined
          ? { ...v, sustain: v.sustain ?? 1, release: v.release ?? ringOf(Number(v.lpg)) }
          : v,
      )
  }
  const open = createMemory()
  globalThis.registerChainEffect!('lpg', ({ value, audioContext, start }) => {
    if (!isReady(audioContext)) return new GainNode(audioContext, { gain: 0 }) // still loading
    const v = value as Controls
    const opening = open(v.orbit, start, Number(v.lpg), Number(v.velocity ?? 1))
    return gate.create(audioContext, { processorOptions: { ...opening, share: FAST, speed: SPEED } })
  })
  rt.onCleanup(() => {
    globalThis.registerChainEffect!('lpg', () => undefined)
    Reflect.deleteProperty(Pattern.prototype, 'lpg')
  })
  return isReady
}
