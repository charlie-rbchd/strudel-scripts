/* eslint-disable no-var -- only var declares a property of globalThis */

// The parts of Strudel and the browser this project uses. Strudel puts its functions on globalThis
// and ships no types, so these are written by hand, and only cover what is needed here.

declare namespace Strudel {
  // a fraction of cycles
  interface Time {
    valueOf(): number
  }
  interface TimeSpan {
    begin: Time
    end: Time
  }
  // an event. `whole` is missing for continuous signals.
  interface Hap {
    value: unknown
    whole?: TimeSpan
    part: TimeSpan
    withValue(fn: (value: unknown) => unknown): Hap
  }
  interface QueryState {
    span: TimeSpan
    controls?: { cyclist?: string; [name: string]: unknown }
  }
  // Pattern.prototype.p, what `name: pattern` calls
  type Register = (this: Pattern, id?: unknown) => Pattern

  // superdough's audio graph
  interface Orbit {
    summingNode: AudioNode
    reverbNode?: AudioNode
    delayNode?: AudioNode & { delayGain?: AudioNode }
  }
  interface AudioController {
    nodes: Record<string, Orbit>
    audioContext: AudioContext & {
      playoutStats?: { underrunEvents: number; fallbackFramesDuration: number } // Chromium only
    }
  }
  // plays one event of a registered sound
  type SoundTrigger = (
    time: number,
    value: unknown,
    onended?: () => void,
  ) => { node: AudioNode; nodes: Record<string, AudioNode>; stop(when?: number): void } | undefined
}

declare class Pattern {
  p?: Strudel.Register
  queryArc(begin: number, end: number, controls?: object): Strudel.Hap[]
  withValue(fn: (value: unknown) => unknown): Pattern
  withHap(fn: (hap: Strudel.Hap) => Strudel.Hap): Pattern
  withHaps(fn: (haps: Strudel.Hap[], state: Strudel.QueryState) => Strudel.Hap[]): Pattern
  set(controls: unknown): Pattern
  // what the prebake adds
  fill(alt: unknown): Pattern
  fillAdd(extra: unknown): Pattern
  fillSet(locks: unknown): Pattern
}
declare function signal(fn: (time: Strudel.Time) => unknown): Pattern
declare function stack(...patterns: Pattern[]): Pattern
declare function reify(value: unknown): Pattern
declare function setGainCurve(fn: (gain: number) => number): void

// these may be missing, depending on the Strudel version
declare var getSuperdoughAudioController: (() => Strudel.AudioController | undefined) | undefined
declare var strudelMirror: { repl?: { state?: { pending: boolean; evalError?: unknown } } } | undefined // the editor
declare var registerSound: ((name: string, trigger: Strudel.SoundTrigger, data?: object) => void) | undefined

// what the prebake adds
declare var mixer: import('./mixer/types').Mixer
declare var knob: (
  name: string,
  def: number,
  min?: number,
  max?: number,
  curve?: import('./mixer/types').Curve,
) => Pattern
declare var knobLink: (
  leader: string,
  min: number,
  max: number,
  curve?: import('./mixer/types').Curve,
  label?: string,
) => Pattern

// state that survives a re-evaluation of the prebake
declare var __mixerCleanup: ((reinstall?: boolean) => void) | undefined
declare var __mixerState: import('./mixer/state').State
declare var __mixerFillKeys: import('./mixer/fills').FillKeys
declare var __mixerFillSeen: Set<string>
declare var __mixerFillState: Map<string, import('./mixer/fills').FillSlots>
declare var __mixerOrbitsOf: Map<string, Set<number>>
declare var __mixerUsers: Map<number, Set<string>>
declare var __mixerGates: Map<AudioNode, import('./mixer/audio').Gate>
declare var __mixerLive: import('./mixer/live-input').LiveInput
declare var __nativeConnect: import('./mixer/audio').Connect

interface VimRegister {
  linewise: boolean
  setText(text?: string, linewise?: boolean, blockwise?: boolean): void
  toString(): string
}
interface Window {
  Vim?: { getRegisterController?(): { unnamedRegister: VimRegister } }
}
