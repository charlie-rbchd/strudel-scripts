import type { Controls } from '../shared/controls'
import { grainClock, grainDefault, GRAIN_CONTROLS, grains } from '../effects/grains'
import { juno } from '../effects/juno'
import { tape } from '../effects/tape'
import { cps } from '../shared/strudel'
import { limiter } from './limiter'
import { stutter } from './stutter'
import { tapeStop } from './tape-stop'

// The effects of master(), one node for each. Strudel makes its own for every note, so these are made here, with the
// same nodes, defaults and order. Those of our own come after them, and the limiter last.

type Params = Record<string, AudioParam | undefined>
interface Effect {
  on: string | string[] // the controls that turn it on
  is?: string // a control that is fixed once it is made
  controls: Record<string, Control>
  also?(): Record<string, number> // parameters that aren't controls
  make(context: BaseAudioContext, v: Controls, start: number): AudioNode // `start` is when it is first heard
}
interface Control {
  param: string
  def: number
  curved?: boolean // goes by setGainCurve
  to?: (value: number) => number // the value of the parameter, where that has another unit
  jumps?: boolean // changes at once, not smoothly
}

const filter = (type: BiquadFilterType, on: string, q: string): Effect => ({
  on,
  controls: { [on]: { param: 'frequency', def: 0 }, [q]: { param: 'Q', def: 1 } },
  make: (context) => new BiquadFilterNode(context, { type }),
})
const gain = (on: string): Effect => ({
  on,
  controls: { [on]: { param: 'gain', def: 1, curved: true } },
  make: (context) => new GainNode(context),
})
const worklet = (on: string, name: string, param: string, def: number): Effect => ({
  on,
  controls: { [on]: { param, def } },
  make: (context) => new AudioWorkletNode(context, name),
})

const EFFECTS: Effect[] = [
  gain('gain'),
  filter('lowpass', 'cutoff', 'resonance'),
  filter('highpass', 'hcutoff', 'hresonance'),
  filter('bandpass', 'bandf', 'bandq'),
  worklet('coarse', 'coarse-processor', 'coarse', 1),
  worklet('crush', 'crush-processor', 'crush', 16),
  {
    on: 'distort',
    is: 'distorttype',
    controls: { distort: { param: 'distort', def: 0 }, distortvol: { param: 'postgain', def: 1, curved: true } },
    make: (context, { distorttype: algorithm = 0 }) =>
      new AudioWorkletNode(context, 'distort-processor', { processorOptions: { algorithm } }),
  },
  {
    on: 'compressor',
    controls: {
      compressor: { param: 'threshold', def: -3 },
      compressorRatio: { param: 'ratio', def: 10 },
      compressorKnee: { param: 'knee', def: 10 },
      compressorAttack: { param: 'attack', def: 0.005 },
      compressorRelease: { param: 'release', def: 0.05 },
    },
    make: (context) => new DynamicsCompressorNode(context),
  },
  gain('postgain'),
  worklet('djf', 'djf-processor', 'value', 0.5),
]

const STEREO: AudioWorkletNodeOptions = { channelCount: 2, channelCountMode: 'explicit', outputChannelCount: [2] }
const OWN: (Effect & { prepare(context: BaseAudioContext): Promise<void> })[] = [
  {
    on: 'grains',
    controls: Object.fromEntries(
      GRAIN_CONTROLS.map((name) => [name, { param: name, def: grainDefault(name), jumps: true }]),
    ),
    also: grainClock,
    make: (context) => grains.create(context, STEREO),
    prepare: grains.prepare,
  },
  {
    on: ['wow', 'flutter'],
    controls: { wow: { param: 'wow', def: 0 }, flutter: { param: 'flutter', def: 0 } },
    make: (context) => tape.create(context, STEREO),
    prepare: tape.prepare,
  },
  {
    on: 'juno',
    controls: { juno: { param: 'mode', def: 0, jumps: true } },
    make: (context) => juno.create(context, STEREO),
    prepare: juno.prepare,
  },
  {
    on: 'stutter', // repeats a cycle
    controls: { stutter: { param: 'seconds', def: 0, to: (n) => (n > 0 ? 1 / n / cps() : 0), jumps: true } },
    make: (context, _, start) => stutter.create(context, { ...STEREO, processorOptions: { start } }),
    prepare: stutter.prepare,
  },
  {
    on: 'tapestop', // cycles
    controls: { tapestop: { param: 'seconds', def: 0, to: (cycles) => cycles / cps(), jumps: true } },
    make: (context, _, start) => tapeStop.create(context, { ...STEREO, processorOptions: { start } }),
    prepare: tapeStop.prepare,
  },
  {
    on: 'limit',
    controls: { limit: { param: 'ceiling', def: 0 } },
    make: (context) => limiter.create(context, STEREO),
    prepare: limiter.prepare,
  },
]
EFFECTS.push(...OWN)
export const OWN_NAMES = OWN.flatMap(({ on }) => on)
export const OWN_CONTROLS = [...new Set(OWN.flatMap(({ on, controls }) => [on, Object.keys(controls)].flat()))]
export const prepareOwn = (context: BaseAudioContext) => Promise.all(OWN.map(({ prepare }) => prepare(context)))
const KNOWN = new Set(EFFECTS.flatMap(({ is, controls }) => [...Object.keys(controls), ...(is ? [is] : [])]))

const isOn = (v: Controls) => (effect: Effect) => [effect.on].flat().some((control) => v[control] !== undefined)
// what needs other nodes when it changes
export const kindOf = (v: Controls) =>
  EFFECTS.filter(isOn(v))
    .map(({ on, is }) => on + (is ? ':' + (v[is] ?? '') : ''))
    .join()
export const unknownIn = (v: Controls) => Object.keys(v).filter((control) => !KNOWN.has(control))

const SMOOTH = 0.01 // seconds, time constant for a value that changes

export interface Chain {
  kind: string
  input: AudioNode
  output: GainNode // to fade it in and out
  set(v: Controls, at: number): void
  dispose(): void
}

// Throws when the worklets aren't loaded yet
export function createChain(context: BaseAudioContext, v: Controls, start = 0): Chain {
  const stereo = { channelCount: 2, channelCountMode: 'explicit' } as const
  const effects = EFFECTS.filter(isOn(v)).map((effect) => ({ ...effect, node: effect.make(context, v, start) }))
  const input = new GainNode(context, stereo)
  const output = new GainNode(context, { ...stereo, gain: 0 })
  // the distortion stops for good when nothing comes in, such as between two notes
  const awake = new ConstantSourceNode(context, { offset: 0 })
  awake.connect(input)
  awake.start()
  const nodes = [input, ...effects.map(({ node }) => node), output]
  nodes.slice(1).forEach((node, i) => nodes[i].connect(node))

  const last = new Map<AudioParam, number>()
  const set = (v: Controls, at: number) => {
    for (const { controls, node, also } of effects) {
      const params = node instanceof AudioWorkletNode ? Object.fromEntries(node.parameters) : (node as object as Params)
      for (const [control, { param: name, def, curved, to = (x: number) => x, jumps }] of Object.entries(controls)) {
        const param = params[name]
        const given = Number(v[control] ?? def)
        if (!param || !Number.isFinite(given)) continue
        const curve = curved ? (globalThis.applyGainCurve ?? ((x) => x)) : (x: number) => x
        const value = Math.min(param.maxValue, Math.max(param.minValue, curve(to(given))))
        if (value === last.get(param)) continue
        if (last.has(param) && jumps) param.setValueAtTime(value, at)
        else if (last.has(param)) param.setTargetAtTime(value, at, SMOOTH)
        else param.value = value
        last.set(param, value)
      }
      for (const [name, value] of Object.entries(also?.() ?? {})) {
        const param = params[name]
        if (!param || value === last.get(param)) continue
        param.setValueAtTime(value, at)
        last.set(param, value)
      }
    }
  }
  const dispose = () => {
    awake.stop()
    nodes.forEach((node) => node.disconnect())
  }
  return { kind: kindOf(v), input, output, set, dispose }
}
