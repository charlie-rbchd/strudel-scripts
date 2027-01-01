import type { Range } from '../shared/range'

export const MODES = ['immediate', 'momentary'] as const
export type Mode = (typeof MODES)[number]
export const VIEWS = ['full', 'tracks', 'hidden'] as const // of the dock, in the order alt+H goes through them
export type View = (typeof VIEWS)[number]
export const followingView = (view: View) => VIEWS[(VIEWS.indexOf(view) + 1) % VIEWS.length]
export type FillQuant = 'cycle' | 'step'
export type FillGrid = [quant: FillQuant, steps: number]

// a track: its number (1 = first) or its key
export type TrackRef = number | string

// what is muted, what is soloed, and the values of the knobs that were moved
export interface Mix {
  muted: Set<string>
  soloed: Set<string>
  params: Record<string, number>
}

// a mix that can go into localStorage
export interface Snapshot {
  muted: string[]
  soloed: string[]
  params: Record<string, number>
}

export interface KnobSpec extends Range {
  step?: number // between two values it can have
}

// The public console API, globalThis.mixer. Each factory adds its own part.
export interface Mixer {
  readonly tracks: string[]
  mute(x: TrackRef): void
  unmute(x: TrackRef): void
  toggleMute(x: TrackRef): void
  muteAll(): void
  unmuteAll(): void
  solo(x: TrackRef): void
  unsolo(x: TrackRef): void
  toggleSolo(x: TrackRef): void
  unsoloAll(): void

  commit(): void
  save(): void
  revert(): void
  restore(): void
  prepareRevert(): void
  prepareRestore(): void
  setMode(mode: Mode): void
  cycleMode(): void

  setLaunchQuant(cycles: number): void
  cycleLaunchQuant(): void

  recallScene(n: number): void
  morphScene(n: number, cycles?: number): void
  morphBack(cycles?: number): void
  morphRestore(cycles?: number): void
  setMorphLen(cycles: number): void
  setFader(position: number): void // from 0 to 1
  playChain(steps?: (number | { scene: number; glide?: boolean; cycles?: number })[]): void // without steps: the one there is
  pauseChain(): void
  storeScene(n: number): void
  prepareScene(n: number): void
  clearScene(n: number): void
  clearScenes(): void
  undoClear(): void
  exportScenes(): void
  importScenes(): Promise<void>

  set(name: string, value: number): void
  nudge(name: string, delta: number): void
  nudgePos(name: string, deltaPosition: number): void
  nudgeAll(name: string, deltaPosition: number): void // with the same knob of the other tracks
  selectKnob(direction: number): void
  assignKnob(n: number): void // to the selected knob
  clearKnobKey(n: number): void
  clearKnobKeys(): void

  setFillQuant(mode: FillQuant, steps?: number): void
  cycleFillGrid(): void

  setView(view: View): void
  cycleView(): void
  toggleRecording(withTracks?: boolean): void // with a file for each track as well
  deleteRecording(): void

  diag(): Record<string, unknown>
  hardReset(): void
  check(): Record<string, boolean>
}
