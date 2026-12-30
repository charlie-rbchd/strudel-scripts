import type { FeatureContext } from '../feature'
import * as strudel from '../shared/strudel'
import { defineWorklet, type Param } from '../shared/worklet'

// lfo({ shape: 'steps' }): sample and hold, a new random value each time that an LFO goes around. Its worklet has the
// parameters of Strudel's LFO, so all that works on those works on this one, such as knobs and other LFOs.
type Values = ArrayLike<number> // one for each sample, or a single one for all of them
export interface StepsParams {
  begin: number // seconds, as `end`
  end: number
  time: number // seconds, at which it is when it begins
  phaseoffset: number
  curve: number
  min: number
  max: number
  frequency: Values
  depth: Values
  dcoffset: Values
}

// It runs in an audio worklet (see worklet.ts), so it can't use anything from outside the function.
export function createSteps(rate: number) {
  const SOON = 0.005 // of a step. A note that starts with a step may be a bit early, and would play the one before it.
  const SMOOTH = 1 - Math.exp(-1 / (0.001 * rate)) // over a millisecond, so that steps of the level don't click
  let phase: number | undefined
  let value: number | undefined
  // from 0 to 1, and always the same for a step. So notes that sound together move together.
  const valueOf = (step: number) => {
    let h = Math.imul(step + 1, 0x9e3779b1)
    h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d)
    h = Math.imul(h ^ (h >>> 12), 0x297a2d39)
    return ((h ^ (h >>> 15)) >>> 0) / 2 ** 32
  }
  const at = (values: Values, i: number) => values[values.length > 1 ? i : 0]

  return (_: Float32Array[], output: Float32Array[], p: StepsParams, frame: number) => {
    const now = frame / rate
    if (now >= p.end) return false
    if (now <= p.begin) return
    phase ??= p.time * at(p.frequency, 0) + p.phaseoffset + SOON
    for (let i = 0; i < output[0].length; i++) {
      const step = valueOf(Math.floor(phase))
      value = value === undefined ? step : value + (step - value) * SMOOTH
      const y = ((value + at(p.dcoffset, i)) * at(p.depth, i)) ** p.curve
      for (const channel of output) channel[i] = Math.min(p.max, Math.max(p.min, y))
      phase += at(p.frequency, i) / rate
    }
  }
}

const LATER = 1e9 // seconds, until Strudel says when
const param = (name: string, defaultValue: number, each = false): Param => ({
  name,
  defaultValue,
  minValue: -LATER,
  maxValue: LATER,
  each,
})
export const steps = defineWorklet(
  'steps',
  [
    param('begin', LATER),
    param('end', LATER),
    param('time', 0),
    param('phaseoffset', 0),
    param('curve', 1),
    param('min', -LATER),
    param('max', LATER),
    param('frequency', 1, true),
    param('depth', 1, true),
    param('dcoffset', 0, true),
    // Strudel sets these on every LFO
    param('shape', 0),
    param('skew', 0),
  ],
  { createSteps },
  `createSteps(sampleRate)`,
)

export function installSteps(rt: FeatureContext, isReady: (context: BaseAudioContext) => boolean) {
  // Strudel only knows its own shapes. It looks up their name right before it makes the node of an LFO, and that is
  // when this one makes the next node ours.
  const shape = {
    toString() {
      const context = strudel.audioController()?.audioContext
      if (context && isReady(context)) {
        const Original = globalThis.AudioWorkletNode
        const Once = new Proxy(Original, {
          construct(_, args: ConstructorParameters<typeof AudioWorkletNode>) {
            restore()
            return args[1] === 'lfo-processor' ? steps.create(args[0], args[2]) : new Original(...args)
          },
        })
        const restore = () => {
          if (globalThis.AudioWorkletNode === Once) globalThis.AudioWorkletNode = Original
        }
        globalThis.AudioWorkletNode = Once
        queueMicrotask(restore) // in case that it was looked up for something else
      }
      return 'square' // while the worklet loads
    },
  }
  const { modulate } = Pattern.prototype
  if (!modulate) return
  const withSteps: typeof modulate = function (this: Pattern, type, config, id) {
    const entries = Object.entries(config ?? {}).map(([key, value]) =>
      type === 'lfo' && ['shape', 'sh'].includes(key.toLowerCase())
        ? [key, reify(value).withValue((name) => (name === 'steps' ? shape : name))]
        : [key, value],
    )
    return modulate.call(this, type, Object.fromEntries(entries), id)
  }
  Pattern.prototype.modulate = withSteps
  rt.onCleanup(() => {
    if (Pattern.prototype.modulate === withSteps) Pattern.prototype.modulate = modulate
  })
}
