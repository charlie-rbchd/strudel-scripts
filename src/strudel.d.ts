/* eslint-disable no-var -- only var declares a property of globalThis */

// The parts of Strudel and the browser this project uses. Strudel puts its functions on globalThis
// and ships no types, so these are written by hand and deliberately loose.

declare class Pattern {
  [method: string]: any
}
declare function signal(fn: (time: any) => unknown): Pattern
declare function stack(...patterns: any[]): Pattern
declare function reify(value: unknown): Pattern
declare function setGainCurve(fn: (gain: number) => number): void

// these may be missing, depending on the Strudel version
declare var getSuperdoughAudioController: (() => any) | undefined
declare var registerSound: ((name: string, trigger: (...args: any[]) => unknown, data?: object) => void) | undefined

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
declare var __mixerState: any
declare var __mixerFillKeys: { held: boolean; at: number; shots: Map<string, { n: number; t: number }> }
declare var __mixerFillSeen: Set<string>
declare var __mixerFillState: Map<string, { last: number | null; hist: Map<number, boolean>; t: number }>
declare var __mixerOrbitsOf: Map<string, Set<number>>
declare var __mixerUsers: Map<number, Set<string>>
declare var __mixerGates: Map<AudioNode, { orbit: number; dry: boolean; gate: GainNode; g: number }>
declare var __mixerLive: {
  stream: MediaStream | null
  source: MediaStreamAudioSourceNode | null
  gain: GainNode | null
}
declare var __nativeConnect: (this: AudioNode, ...args: any[]) => any

interface Window {
  Vim?: any
}
