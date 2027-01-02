import type { Controls } from '../shared/controls'
import { createBypass, createEntry, FADE, type Bypass } from '../effects/bypass'
import { createModulators, takeModulations, type Modulators } from '../effects/modulate'
import { level } from '../effects/level'
import { orderOf, rearrange, USUAL, type Order } from '../effects/order'
import {
  canModulate,
  curved,
  RUNNING,
  RUNNING_CONTROLS,
  STEREO,
  type Control,
  type RunningEffect,
} from '../effects/running'
import { prepareWire } from '../effects/wire'
import { limiter } from './limiter'

// The effects of master(), one node for each. Strudel makes its own for every note, so these are made here, with the
// same nodes, defaults and order. Those of our own come after them, then the djf, and the limiter last.

type Params = Record<string, AudioParam | undefined>
interface Effect {
  on: string | string[] // the controls that turn it on
  is?: string // a control that is fixed once it is made
  controls: Record<string, Control>
  also?(v: Controls): Record<string, number> // parameters that aren't controls
  make(context: BaseAudioContext, v: Controls, start: number): AudioNode // `start` is when it is first heard
  follow?: RunningEffect['follow']
  end?: RunningEffect['end']
}

const filter = (type: BiquadFilterType, on: string, q: string): Effect => ({
  on,
  controls: { [on]: { param: 'frequency', def: 0 }, [q]: { param: 'Q', def: 1 } },
  make: (context) => new BiquadFilterNode(context, { type }),
})
const gain = (on: string): Effect => ({
  on,
  controls: { [on]: { param: 'gain', def: 1, to: curved } },
  make: (context) => new GainNode(context),
})
const worklet = (on: string, name: string, param: string, def: number): Effect => ({
  on,
  controls: { [on]: { param, def } },
  make: (context) => new AudioWorkletNode(context, name),
})

// Strudel's filters would never sound again after something that isn't a sound. Our own worklets take that out.
export const CLEAN = 'clean'
const clean: Effect = { on: CLEAN, controls: {}, make: (context) => level.create(context, STEREO) }

const EFFECTS: Effect[] = [
  clean,
  gain('gain'),
  filter('lowpass', 'cutoff', 'resonance'),
  filter('highpass', 'hcutoff', 'hresonance'),
  filter('bandpass', 'bandf', 'bandq'),
  worklet('coarse', 'coarse-processor', 'coarse', 1),
  worklet('crush', 'crush-processor', 'crush', 16),
  {
    on: 'distort',
    is: 'distorttype',
    controls: { distort: { param: 'distort', def: 0 }, distortvol: { param: 'postgain', def: 1, to: curved } },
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
]

const LIMIT = {
  on: 'limit',
  controls: { limit: { param: 'ceiling', def: 0 } },
  make: (context: BaseAudioContext) => limiter.create(context, STEREO),
  prepare: limiter.prepare,
}
const OWN = [...RUNNING, LIMIT]
const FIRST_MOVABLE = EFFECTS.length
EFFECTS.push(...RUNNING, worklet('djf', 'djf-processor', 'value', 0.5), LIMIT) // see order.ts
export const OWN_NAMES = OWN.flatMap(({ on }) => on)
export const OWN_CONTROLS = [
  ...new Set([...RUNNING_CONTROLS, ...OWN.flatMap(({ on, controls }) => [on, Object.keys(controls)].flat())]),
]
export const prepareOwn = (context: BaseAudioContext) =>
  Promise.all([prepareWire, ...OWN.map(({ prepare }) => prepare)].map((prepare) => prepare(context)))
const KNOWN = new Set([
  ...OWN_CONTROLS,
  ...EFFECTS.flatMap(({ is, controls }) => [...Object.keys(controls), ...(is ? [is] : [])]),
])

const isOn = (v: Controls) => (effect: Effect) => [effect.on].flat().some((control) => v[control] !== undefined)
// what moves them. There are no notes here, so no envelopes.
const MODULATIONS = ['lfo', 'bmod'] as const
const modulationsIn = (v: Controls) => takeModulations(v, canModulate(EFFECTS, v), MODULATIONS)
export const unknownIn = (v: Controls) => {
  const left: Controls = { ...v, ...modulationsIn(v).rest }
  return Object.keys(v).filter((control) => !KNOWN.has(control) && left[control] !== undefined)
}

const SMOOTH = 0.01 // seconds, time constant for a value that changes

export interface Chain {
  input: AudioNode
  output: AudioNode
  set(v: Controls, at: number): void
  nodeOn(control: string): AudioNode | undefined // of the effect that it turns on
  dispose(): void
}
// an effect in the chain
interface Link {
  place: number // in EFFECTS
  is: unknown // what it was made with, and can't change
  effect: Effect
  node: AudioNode
  bypass: Bypass
  last: Map<AudioParam, number> // the values it was given
  modulators: Modulators
  leaving?: ReturnType<typeof setTimeout>
}

// Effects come and go one by one, so that the others go on: grains ring, and a tape keeps what it has
export function createChain(context: BaseAudioContext): Chain {
  const stereo = { channelCount: 2, channelCountMode: 'explicit' } as const
  const [input, output] = [0, 1].map(() => new GainNode(context, stereo))
  const last = createEntry(context, output)
  input.connect(last.input)
  // the distortion stops for good when nothing comes in, such as between two notes
  const awake = new ConstantSourceNode(context, { offset: 0 })
  awake.connect(input)
  awake.start()
  let links: Link[] = [] // in order
  let [order, wanted] = [USUAL, USUAL]
  let finish: (() => void) | undefined // of the change to another order, right away
  const sorted = (all: Link[], order: Order) => {
    const at = ({ place }: Link) => {
      const i = order.indexOf(place - FIRST_MOVABLE)
      return i < 0 ? place : FIRST_MOVABLE + i // the others stay where they are
    }
    return [...all].sort((a, b) => at(a) - at(b))
  }

  const around = (link: Link) => {
    const i = links.indexOf(link)
    return [links[i - 1]?.bypass.output ?? input, links[i + 1]?.bypass.input ?? last.input]
  }
  const add = (link: Link) => {
    while (finish) finish()
    links = sorted([...links, link], order)
    const [from, to] = around(link)
    from.connect(link.bypass.input)
    link.bypass.output.connect(to)
    from.disconnect(to)
  }
  const end = ({ effect, node, modulators }: Link) => {
    modulators.remove()
    if (node instanceof AudioWorkletNode) effect.end?.(node)
  }
  const drop = (link: Link) => {
    clearTimeout(link.leaving)
    while (finish) finish()
    const [from, to] = around(link)
    links = links.filter((x) => x !== link)
    from.connect(to)
    from.disconnect(link.bypass.input)
    end(link)
    link.bypass.remove()
  }

  const arrange = (next: Order) => {
    wanted = next
    if (finish) return // it goes on to this one
    const then = sorted(links, next)
    if (then.every((link, i) => link === links[i])) {
      order = next
      return
    }
    const row = (all: Link[]) => all.map(({ bypass }) => bypass)
    finish = rearrange(context, [input, row(links), row(then), last], () => {
      order = next
      links = then
      finish = undefined
      arrange(wanted)
    })
  }

  type On = ReturnType<typeof modulationsIn>['on']
  const setLink = ({ effect, node, last, modulators }: Link, v: Controls, on: On, at: number) => {
    const { controls, also, follow } = effect
    const params = node instanceof AudioWorkletNode ? Object.fromEntries(node.parameters) : (node as object as Params)
    for (const [control, { param: name, def, to = (x: number) => x, jumps, by = name }] of Object.entries(controls)) {
      const param = params[name]
      const given = Number(v[control] ?? def)
      if (!param || !Number.isFinite(given)) continue
      const value = Math.min(param.maxValue, Math.max(param.minValue, to(given)))
      if (params[by]) modulators.set(params[by], value, on.get(control) ?? [], at)
      if (value === last.get(param)) continue
      if (last.has(param) && jumps) param.setValueAtTime(value, at)
      else if (last.has(param)) param.setTargetAtTime(value, at, SMOOTH)
      else param.value = value
      last.set(param, value)
    }
    if (node instanceof AudioWorkletNode) follow?.(node, v, at)
    for (const [name, value] of Object.entries(also?.(v) ?? {})) {
      const param = params[name]
      if (!param || value === last.get(param)) continue
      param.setValueAtTime(value, at)
      last.set(param, value)
    }
  }

  return {
    input,
    output,
    // Throws when the worklets aren't loaded yet, and then nothing changes
    set(v, at) {
      const start = Math.max(at, context.currentTime + 0.01)
      const stays = new Set<Link>()
      const added: Link[] = []
      EFFECTS.forEach((effect, place) => {
        if (!isOn(v)(effect)) return
        const is = effect.is && v[effect.is]
        const link = links.find((x) => !x.leaving && x.place === place && x.is === is)
        if (link) return stays.add(link)
        const node = effect.make(context, v, start)
        added.push({
          place,
          is,
          effect,
          node,
          bypass: createBypass(context, node),
          last: new Map(),
          modulators: createModulators(context),
        })
      })
      const gone = links.filter((link) => !link.leaving && !stays.has(link))
      added.forEach(add)
      arrange(orderOf(v.fxorder))
      // from when all are there, so that none fades by itself, and up to the note that starts with them
      const turn = Math.max(at - FADE, context.currentTime + 0.01)
      added.forEach(({ bypass }) => bypass.turn(true, turn))
      gone.forEach((link) => {
        const end = link.bypass.turn(false, turn)
        link.leaving = setTimeout(() => drop(link), (end - context.currentTime + 0.1) * 1000)
      })
      const { on } = modulationsIn(v)
      links.forEach((link) => link.leaving || setLink(link, v, on, at))
      links.forEach(({ modulators }) => modulators.tidy())
    },
    nodeOn: (control) => links.find(({ effect, leaving }) => !leaving && [effect.on].flat().includes(control))?.node,
    dispose() {
      awake.stop()
      while (finish) finish()
      links.forEach((link) => {
        clearTimeout(link.leaving)
        end(link)
        link.bypass.remove()
      })
      ;[awake, input, last.input, last.second, output].forEach((node) => node.disconnect())
    },
  }
}
