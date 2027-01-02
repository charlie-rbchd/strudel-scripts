import type { FeatureContext } from '../feature'
import * as strudel from './strudel'

// Effects of our own, which run in an audio worklet. The worklet gets them as text, so their functions can't use
// anything from outside of themselves, and get each other as arguments.
//
// What changes with every sample is in a Float64Array, or in local variables that are stored after each block. In a
// variable that a function shares with others, each new number takes the browser some memory, which makes it slow.

// What an effect does with a block. `frame` is the time of its first sample, in samples.
// It returns false when it is over, if that isn't when its input ends.
// One can have `receive`, for the messages to its node, which it can answer with `this.port`.
export type Run<Params> = (input: Float32Array[], output: Float32Array[], params: Params, frame: number) => void | false

// A parameter: its default, and from where to where it goes. With 'each', the effect gets a list with its value for each
// sample, or a single one while it stays the same.
export type Param = readonly [otherwise: number, from: number, to: number, each?: 'each']

// What a modulator adds to another parameter, up to the speed of a sound. That one is smooth, and this isn't.
export type Mod = ArrayLike<number>
export const BY_MOD: Param = [0, -1e9, 1e9, 'each']

const LOUDEST = 20 // that a sound can be, where 1 is as loud as it gets out

// Code for the audio thread. It calls `register` with its processors, and `NAME` or a name that starts with it. That name
// changes with the code, since a processor can't be replaced. `prepare` has to be done before the first node of a context.
//
// It gives all that comes in to `clean`, which takes out what isn't a sound: a filter of Strudel that moves too fast can
// break, and gives numbers without end, or none at all. What plays its own sound again would keep those for good.
//
// It gets the time of each block from a `createClock()` of its own. While the page connects something, the browser can
// leave `currentFrame` at the block before.
export function defineModule(title: string, code: string) {
  const name = title + '-' + [...code].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7).toString(36)
  const add = async (context: BaseAudioContext) => {
    try {
      // another feature, or an earlier run of the prebake, may have added it already. The message ends this one.
      new AudioWorkletNode(context, name, { processorOptions: {} }).port.postMessage(0)
    } catch (_) {
      const text = `const NAME = '${name}'
const register = (name, processor) => {
  try {
    registerProcessor(name, processor)
  } catch (_) {
    // another feature was adding it at the same time
  }
}
const clean = (input) => {
  for (const side of input) for (let i = 0; i < side.length; i++) if (!(Math.abs(side[i]) < ${LOUDEST})) side[i] = 0
}
const createClock = () => {
  let [last, again] = [-1, 0]
  return (length) => {
    again = currentFrame === last ? again + 1 : 0
    last = currentFrame
    return last + again * length
  }
}
${code}`
      const url = URL.createObjectURL(new Blob([text], { type: 'text/javascript' }))
      await context.audioWorklet.addModule(url).finally(() => URL.revokeObjectURL(url))
    }
  }
  const ready = new WeakMap<BaseAudioContext, Promise<void>>()
  const prepare = (context: BaseAudioContext) => {
    if (!ready.has(context)) ready.set(context, add(context))
    return ready.get(context)!
  }
  return { name, prepare }
}

const TAIL = 0.03 // seconds that an effect goes on after its input ended, for what it still has to play

export function defineWorklet(
  title: string,
  params: Record<string, Param>,
  functions: Record<string, (...args: never[]) => unknown>, // by name, as the build may give them another one
  make: string, // JavaScript that makes the Run, from those functions, `sampleRate` and the `options` of the node
) {
  const descriptors = Object.entries(params).map(([name, [defaultValue, minValue, maxValue, each]]) => {
    return { name, defaultValue, minValue, maxValue, automationRate: each ? 'a-rate' : 'k-rate' }
  })
  const code = `
${Object.entries(functions)
  .map(([name, fn]) => `const ${name} = ${fn}`)
  .join('\n')}
const EACH = new Set(${JSON.stringify(Object.keys(params).filter((name) => params[name][3]))})
register(NAME, class extends AudioWorkletProcessor {
  static parameterDescriptors = ${JSON.stringify(descriptors)}
  constructor({ processorOptions: options }) {
    super()
    this.run = ${make}
    this.clock = createClock()
    this.values = {}
    this.waiting = true // until it is connected, which may be a moment after it was made
    this.left = 0
    this.port.onmessage = ({ data }) => {
      if (data && this.run.receive) return this.run.receive(data)
      this.waiting = false
      this.port.close() // or all this would stay in memory when its node listens, even after it ended
    }
  }
  process([input = []], [output], parameters) {
    if (input.length) {
      this.waiting = false
      this.left = ${TAIL} * sampleRate
    } else this.left -= output[0].length
    clean(input)
    for (const name in parameters) this.values[name] = EACH.has(name) ? parameters[name] : parameters[name][0]
    if (this.run(input, output, this.values, this.clock(output[0].length)) === false) return false
    return this.waiting || this.left > 0 // false ends it for good
  }
})`
  const { name, prepare } = defineModule(title, code)
  const create = (context: BaseAudioContext, options: AudioWorkletNodeOptions = {}) =>
    new AudioWorkletNode(context, name, { ...options, processorOptions: options.processorOptions ?? {} })
  return { create, prepare }
}

// Load worklets ahead of the first note, which may be a long one. Returns whether a context has all of them yet.
export function preload(rt: FeatureContext, feature: string, worklets: Pick<Worklet, 'prepare'>[]) {
  const loaded = new WeakMap<BaseAudioContext, 'loading' | 'ready'>()
  const isReady = (context: BaseAudioContext) => {
    if (!loaded.has(context)) {
      loaded.set(context, 'loading')
      Promise.all(worklets.map((worklet) => worklet.prepare(context))).then(
        () => loaded.set(context, 'ready'),
        (err) => console.warn(feature + ':', err),
      )
    }
    return loaded.get(context) === 'ready'
  }
  // once the prebake has run, since it can have settings for the audio
  const timer = setTimeout(() => {
    const context = strudel.audioController()?.audioContext
    if (context?.audioWorklet) isReady(context)
  })
  rt.onCleanup(() => clearTimeout(timer))
  return isReady
}
type Worklet = ReturnType<typeof defineWorklet>
