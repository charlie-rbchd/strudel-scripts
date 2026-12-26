export type Mode = 'immediate' | 'prepared' | 'momentary'
export type Curve = 'lin' | 'log'
export type FillQuant = 'cycle' | 'step'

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

export interface KnobSpec {
  min: number
  max: number
  curve: Curve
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
  storeScene(n: number): void
  prepareScene(n: number): void
  clearScene(n: number): void
  clearScenes(): void
  undoClear(): void

  set(name: string, value: number): void
  nudge(name: string, delta: number): void
  nudgePos(name: string, deltaPosition: number): void
  selectKnob(direction: number): void

  setFillQuant(mode: FillQuant, steps?: number): void
  cycleFillGrid(): void
  setShotLen(n: number): void

  toggleOverlay(): void

  liveInput: {
    start(deviceId?: string): Promise<void>
    stop(): void
    toggle(): void
    setBoost(dB: number): void
    status(): { running: boolean; starting: boolean; boost: number }
    devices(): Promise<{ id: string; label: string }[]>
  }

  diag(): Record<string, unknown>
  hardReset(): void
  check(): Record<string, boolean>
}
