import { level } from './effects/level'
import type { FeatureContext } from './feature'
import { preload } from './shared/worklet'

// Fixes for clear bugs of Strudel, until it has them itself. Nothing here may change how a pattern sounds that
// already plays as it should. docs/internals.md has the cause of each.

// These worklets have an `end` of 0 until Strudel sets it, right after making them. If the browser is busy in
// between, they stop before they begin, and the note is silent. So they wait from the start instead.
const TIMED = [
  'pulse-oscillator',
  'byte-beat-processor',
  'goabd-freq-env-processor',
  'lfo-processor',
  'envelope-processor',
]
const LATER = 1e9 // seconds

// When the window changes size, Strudel gives hydra's canvas its new size, but doesn't tell hydra. It would go on drawing
// at the old size, so the picture is cropped or stretched.
const RESIZED = 250 // milliseconds. Strudel changes the canvas 200 ms after the last change of the window.
function fixHydraSize(rt: FeatureContext) {
  let timer: ReturnType<typeof setTimeout> | undefined
  rt.listen('resize', () => {
    clearTimeout(timer)
    timer = setTimeout(() => {
      const canvas = document.querySelector<HTMLCanvasElement>('#hydra-canvas')
      if (canvas) globalThis.setResolution?.(canvas.width, canvas.height)
    }, RESIZED)
  })
  rt.onCleanup(() => clearTimeout(timer))
}

// Strudel uses the filter of a note that ended again for a new one. Now and then, the browser leaves such a filter off
// for the whole of the new note, which is then silent. So let each note have a new one. Strudel marks the nodes that it
// uses again with a symbol of its own, which is only known once a filter has it.
function fixReusedFilters(rt: FeatureContext) {
  const context = BaseAudioContext.prototype
  const { createBiquadFilter } = context
  let last: BiquadFilterNode | undefined // until the symbol is known
  const create = function (this: BaseAudioContext) {
    const mark = last && Object.getOwnPropertySymbols(last).find((s) => s.description === 'nodePoolKey')
    if (mark) {
      Object.defineProperty(BiquadFilterNode.prototype, mark, { configurable: true, get: () => undefined, set() {} })
      rt.onCleanup(() => Reflect.deleteProperty(BiquadFilterNode.prototype, mark))
      Reflect.deleteProperty(last!, mark)
      restore()
    }
    return (last = createBiquadFilter.call(this))
  }
  const restore = () => {
    if (context.createBiquadFilter === create) context.createBiquadFilter = createBiquadFilter
  }
  context.createBiquadFilter = create
  rt.onCleanup(restore)
}

// What is in the delay goes around in it. Most sounds get softer each time, but one that broke, as from a filter that moves
// too fast, doesn't: everything on that orbit would be silent from then on. So each round goes through a worklet of ours,
// which takes out what isn't a sound, and leaves the rest as it is.
function fixBrokenDelay(rt: FeatureContext) {
  const context = BaseAudioContext.prototype
  const { createFeedbackDelay } = context
  if (!createFeedbackDelay) return
  const isReady = preload(rt, 'strudel-fixes', [level])
  const create: typeof createFeedbackDelay = function (this: BaseAudioContext, ...settings) {
    const delay = createFeedbackDelay.apply(this, settings)
    const { feedbackGain, disconnect } = delay
    if (feedbackGain && isReady(this)) {
      const clean = level.create(this)
      feedbackGain.disconnect()
      feedbackGain.connect(clean).connect(delay)
      // without the delay, nothing would ask for its sound anymore, so it would never get to its end
      delay.disconnect = (...to: unknown[]) => {
        Reflect.apply(disconnect, delay, to)
        if (!to.length) clean.disconnect()
      }
    }
    return delay
  }
  context.createFeedbackDelay = create
  rt.onCleanup(() => {
    if (context.createFeedbackDelay === create) context.createFeedbackDelay = createFeedbackDelay
  })
}

export function installStrudelFixes(rt: FeatureContext) {
  fixHydraSize(rt)
  fixReusedFilters(rt)
  fixBrokenDelay(rt)
  const Original = globalThis.AudioWorkletNode
  const Fixed = new Proxy(Original, {
    construct(target, [context, name, options]: ConstructorParameters<typeof AudioWorkletNode>, newTarget) {
      const parameterData = { begin: LATER, end: LATER, ...options?.parameterData }
      const args = [context, name, TIMED.includes(name) ? { ...options, parameterData } : options]
      return Reflect.construct(target, args, newTarget) as AudioWorkletNode
    },
  })
  globalThis.AudioWorkletNode = Fixed
  return () => {
    // unless something else has replaced it since
    if (globalThis.AudioWorkletNode === Fixed) globalThis.AudioWorkletNode = Original
  }
}
