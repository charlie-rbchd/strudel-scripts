import type { Controls } from '../shared/controls'
import { extensions } from '../shared/extensions'
import { cps } from '../shared/strudel'
import { GRAIN_CONTROLS, grainClock, grainDefault, grains } from './grains'
import { haze, HAZE_CONTROLS, hazeDefault } from './haze'
import { setByHand, watchLayers } from './loops'
import { feedGrains, stopFeeding } from './per-grain'
import { endReel, setReel } from './reels'
import { diode, DIODE_CONTROLS, diodeDefault } from './diode'
import { glow, GLOW_CONTROLS, glowDefault, resonatorOf } from './glow'
import { level } from './level'
import { shimmer, SHIMMER_CONTROLS, shimmerDefault } from './shimmer'
import { stutter } from './stutter'
import { sway, SWAY_CONTROLS, swayDefault } from './sway'
import { peaks, PEAKS_CONTROLS, peaksDefault, typeOf } from './peaks'
import { tape, TAPE_CONTROLS, tapeDefault } from './tape'
import { tapeSpeed } from './tape-speed'
import { tapeStop } from './tape-stop'
import { wear, WEAR_CONTROLS } from './wear'

// The effects that need to run all the time, as they play what was heard before. So they can't be made for each note, as
// Strudel does: they go on a track as a whole (see track.ts) and on the whole mix (see master()), in this order unless fxorder() changes it.

export interface Control {
  param: string
  def: number
  to?: (value: number) => number // the value of the parameter, where that has another unit
  jumps?: boolean // changes at once, not smoothly
  springs?: boolean // a button on it goes back by itself
  by?: string // another parameter for what modulators add, up to the speed of a sound
  isFixed?: boolean // can't be modulated
}
// goes by setGainCurve, as gain does
export const curved = (x: number) => (globalThis.applyGainCurve ?? ((x: number) => x))(x)
export interface RunningEffect {
  on: string | string[] // the controls that turn it on
  isLast?: boolean // after the others and the djf, whatever the order
  controls: Record<string, Control>
  names?: string[] // the controls whose values aren't numbers, which `follow` gets
  also?(v: Controls): Record<string, number> // parameters that aren't controls
  endless?: string[] // the controls that keep it going when nothing plays, until they are at their default
  make(context: BaseAudioContext, v: Controls, start: number): AudioWorkletNode // `start` is when it is first heard
  prepare(context: BaseAudioContext): Promise<void>
  // for values that aren't numbers: gets them each time, and when the node goes
  follow?(node: AudioWorkletNode, v: Controls, at: number): void
  off?(node: AudioWorkletNode, at: number): void // when a note doesn't have it
  end?(node: AudioWorkletNode): void
}

// the controls of these effects that lfo() and the like can be on, for a note or a mix with these values
export const canModulate = (effects: Pick<RunningEffect, 'on' | 'controls'>[], v: Controls) => (name: string) =>
  effects.some(({ on, controls }) => {
    const isOn = [on].flat().some((control) => v[control] !== undefined)
    return isOn && controls[name] && !controls[name].isFixed
  })

// what a parameter gets for the value of a control
export const paramValue = ({ def, to = (x) => x }: Control, param: AudioParam, value: unknown) => {
  const given = Number(value ?? def)
  return Math.min(param.maxValue, Math.max(param.minValue, to(Number.isFinite(given) ? given : def)))
}

export const STEREO: AudioWorkletNodeOptions = {
  channelCount: 2,
  channelCountMode: 'explicit',
  outputChannelCount: [2],
}
const latencyOf = (v: Controls) => Math.max(0, ...extensions().map((x) => x.latency?.(v) ?? 0))
export const RUNNING: RunningEffect[] = [
  {
    on: 'glow',
    controls: Object.fromEntries(
      GLOW_CONTROLS.map((name) => [name, { param: name, def: glowDefault(name), jumps: true }]),
    ),
    names: ['glownote', 'glowmodel'],
    also: resonatorOf,
    make: (context) => glow.create(context, STEREO),
    prepare: glow.prepare,
  },
  {
    on: 'peaks',
    controls: Object.fromEntries(
      PEAKS_CONTROLS.map((name) => [
        name,
        {
          param: name,
          def: peaksDefault(name),
          jumps: true,
          by: ['peaksfreq', 'peaksspread'].includes(name) ? name + 'by' : undefined,
        },
      ]),
    ),
    names: ['peakstype'],
    also: typeOf,
    make: (context) => peaks.create(context, STEREO),
    prepare: peaks.prepare,
  },
  {
    on: 'diode',
    controls: Object.fromEntries(
      DIODE_CONTROLS.map((name) => [
        name,
        {
          param: name,
          def: diodeDefault(name),
          jumps: true,
          by: name === 'diodefreq' ? 'diodefreqby' : undefined,
        },
      ]),
    ),
    endless: ['diodeq'],
    make: (context) => diode.create(context, STEREO),
    prepare: diode.prepare,
  },
  {
    on: 'sway',
    controls: Object.fromEntries(
      SWAY_CONTROLS.map((name) => [name, { param: name, def: swayDefault(name), jumps: true }]),
    ),
    make: (context) => sway.create(context, STEREO),
    prepare: sway.prepare,
  },
  {
    on: ['looper', 'grains'],
    controls: Object.fromEntries(
      GRAIN_CONTROLS.map((name) => [
        name,
        { param: name, def: grainDefault(name), jumps: true, springs: name === 'loopclear' },
      ]),
    ),
    // only for the loop: grains on their own play what you sing as soon as it is there
    also: (v) => ({ ...grainClock(), latency: v.looper === undefined ? 0 : latencyOf(v) }),
    endless: ['grainfreeze', 'grainfeedback', 'looper', 'looprecord'],
    make: (context) => watchLayers(grains.create(context, STEREO)),
    prepare: grains.prepare,
    names: ['loopreel'],
    follow(node, v, at) {
      feedGrains(node, v, at)
      setReel(node, v, at)
      setByHand(node, v)
    },
    off: (node, at) => setReel(node, {}, at),
    end(node) {
      stopFeeding(node)
      endReel(node)
    },
  },
  {
    on: 'haze',
    controls: Object.fromEntries(
      HAZE_CONTROLS.map((name) => [name, { param: name, def: hazeDefault(name), jumps: true }]),
    ),
    also: grainClock,
    endless: ['hazedecay', 'hazeq'],
    make: (context) => haze.create(context, STEREO),
    prepare: haze.prepare,
  },
  {
    on: 'shimmer',
    controls: Object.fromEntries(
      SHIMMER_CONTROLS.map((name) => [name, { param: name, def: shimmerDefault(name), jumps: true }]),
    ),
    make: (context) => shimmer.create(context, STEREO),
    prepare: shimmer.prepare,
  },
  {
    on: ['wow', 'flutter'],
    controls: Object.fromEntries(
      TAPE_CONTROLS.map((name) => [name, { param: name, def: tapeDefault(name), jumps: true }]),
    ),
    make: (context) => tape.create(context, STEREO),
    prepare: tape.prepare,
  },
  {
    on: 'tapespeed',
    controls: {
      tapespeed: { param: 'tapespeed', def: 1, jumps: true },
      tapelength: { param: 'tapelength', def: 1, jumps: true }, // cycles
    },
    also: grainClock,
    endless: ['tapespeed'],
    make: (context) => tapeSpeed.create(context, STEREO),
    prepare: tapeSpeed.prepare,
  },
  {
    on: WEAR_CONTROLS,
    controls: Object.fromEntries(WEAR_CONTROLS.map((name) => [name, { param: name, def: 0 }])),
    make: (context) => wear.create(context, STEREO),
    prepare: wear.prepare,
  },
  {
    on: 'stutter', // repeats a cycle
    controls: {
      stutter: { param: 'seconds', def: 0, to: (n) => (n > 0 ? 1 / n / cps() : 0), jumps: true, isFixed: true },
    },
    endless: ['stutter'],
    make: (context, _, start) => stutter.create(context, { ...STEREO, processorOptions: { start } }),
    prepare: stutter.prepare,
  },
  {
    on: 'tapestop', // cycles
    controls: { tapestop: { param: 'seconds', def: 0, to: (cycles) => cycles / cps(), jumps: true, isFixed: true } },
    make: (context, _, start) => tapeStop.create(context, { ...STEREO, processorOptions: { start } }),
    prepare: tapeStop.prepare,
  },
  {
    on: 'level',
    isLast: true,
    controls: {
      level: { param: 'level', def: 1, to: curved, jumps: true, by: 'levelby' },
    },
    make: (context) => level.create(context, STEREO),
    prepare: level.prepare,
  },
]
// and the values that end them
export const ENDLESS = Object.fromEntries(
  RUNNING.flatMap(({ endless = [], controls }) => endless.map((name) => [name, controls[name].def])),
)
// Those that turn an effect on, with the values at which it does nothing. An effect that is still to come is there
// before that, as it may play what was heard until then.
export const turnsOn = ({ on }: RunningEffect, names: Set<string>) => [on].flat().some((name) => names.has(name))
export const NEUTRAL = Object.fromEntries(
  RUNNING.flatMap(({ on, controls }) => [on].flat().map((name) => [name, controls[name].def])),
)
// other names for some
export const ALIASES: Record<string, string[] | undefined> = {
  fxbusgain: ['fxbgain'], // as Strudel has bgain
  grainfeedback: ['grainfb'], // and delayfb
  shimmerfeedback: ['shimmerfb'],
  looprecord: ['looprec'],
  loopwear: ['grainwear'], // what it was before
}
export const RUNNING_CONTROLS = [
  ...RUNNING.flatMap(({ controls, names = [] }) => [...Object.keys(controls), ...names]),
  'fxorder', // see order.ts
]
// The settings that a control also takes in one string, as in haze(".5:.25:.7"). The manual has them in the same order.
export const LISTS: Record<string, string[] | undefined> = {
  glow: ['glownote', 'glowmodel', 'glowstructure', 'glowbrightness', 'glowdamping', 'glowposition'],
  peaks: ['peaksfreq', 'peaksspread', 'peakswidth', 'peaksq', 'peakstype'],
  diode: ['diodefreq', 'diodeq', 'diodesalt', 'diodelp', 'diodehp'],
  sway: ['swayrate', 'swaydepth', 'swaywidth'],
  grains: [
    ...['graindensity', 'grainjitter', 'graindelay', 'grainsize', 'grainpitch', 'grainshape', 'grainfeedback'],
    ...['grainfreeze', 'grainseek'],
  ],
  looper: ['looptime', 'looplevel', 'looprecord', 'looprounds', 'loopclear', 'loopreel'],
  haze: ['hazetime', 'hazedecay', 'hazedensity', 'hazewidth', 'hazefilter', 'hazeq', 'hazedegrade', 'hazeself'],
  shimmer: ['shimmersize', 'shimmerfeedback', 'shimmerpitch'],
  wow: ['wowrate'],
  flutter: ['flutterrate'],
  tapespeed: ['tapelength'],
}
// Returns a function that undoes this
export function registerRunning(controls: string[]) {
  for (const name of controls)
    globalThis.registerControl!(LISTS[name] ? [name, ...LISTS[name]] : name, ...(ALIASES[name] ?? []))
  return () =>
    controls
      .flatMap((name) => [name, ...(ALIASES[name] ?? [])])
      .forEach((name) => Reflect.deleteProperty(Pattern.prototype, name))
}
