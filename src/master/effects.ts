import type { Controls } from '../shared/controls'
import { createLimiterNode } from './limiter'

// The effects of master(), one node for each. Strudel makes its own for every note, so these are made here, with the
// same nodes, defaults and order. Only the limiter isn't one of Strudel's.

type Params = Record<string, AudioParam | undefined>
interface Effect {
  on: string // the control that turns it on
  is?: string // a control that is fixed once it is made
  controls: Record<string, { param: string; def: number; curved?: boolean }> // `curved`: goes by setGainCurve
  make(context: BaseAudioContext, v: Controls): AudioNode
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

const EFFECTS: Effect[] = [
  gain('gain'),
  filter('lowpass', 'cutoff', 'resonance'),
  filter('highpass', 'hcutoff', 'hresonance'),
  filter('bandpass', 'bandf', 'bandq'),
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
  {
    on: 'djf',
    controls: { djf: { param: 'value', def: 0.5 } },
    make: (context) => new AudioWorkletNode(context, 'djf-processor'),
  },
  {
    on: 'limit',
    controls: { limit: { param: 'ceiling', def: 0 } },
    make: createLimiterNode,
  },
]
const KNOWN = new Set(EFFECTS.flatMap(({ is, controls }) => [...Object.keys(controls), ...(is ? [is] : [])]))

const isOn = (v: Controls) => (effect: Effect) => v[effect.on] !== undefined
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
export function createChain(context: BaseAudioContext, v: Controls): Chain {
  const stereo = { channelCount: 2, channelCountMode: 'explicit' } as const
  const effects = EFFECTS.filter(isOn(v)).map((effect) => ({ ...effect, node: effect.make(context, v) }))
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
    for (const { controls, node } of effects) {
      const params = node instanceof AudioWorkletNode ? Object.fromEntries(node.parameters) : (node as object as Params)
      for (const [control, { param: name, def, curved }] of Object.entries(controls)) {
        const param = params[name]
        const given = Number(v[control] ?? def)
        if (!param || !Number.isFinite(given)) continue
        const curve = curved ? (globalThis.applyGainCurve ?? ((x) => x)) : (x: number) => x
        const value = Math.min(param.maxValue, Math.max(param.minValue, curve(given)))
        if (value === last.get(param)) continue
        if (last.has(param)) param.setTargetAtTime(value, at, SMOOTH)
        else param.value = value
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
