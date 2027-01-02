/* oxlint-disable no-var -- only var declares a property of globalThis */

// The parts of Strudel and the browser this project uses. Strudel puts its functions on globalThis
// and ships no types, so these are written by hand, and only cover what is needed here.

declare namespace Strudel {
  interface Hydra {
    hush(): void
  }
  // a fraction of cycles
  interface Time {
    valueOf(): number
    add(x: Time | number): Time
    sub(x: Time | number): Time
    div(x: number): Time
    sam(): Time // the start of its cycle
  }
  interface TimeSpan {
    begin: Time
    end: Time
    withTime(fn: (time: Time) => Time): TimeSpan // both ends
    spanCycles: TimeSpan[] // the part in each cycle
  }
  // an event. `whole` is missing for continuous signals.
  interface Hap {
    value: unknown
    whole?: TimeSpan
    part: TimeSpan
    hasOnset(): boolean
    duration: Time // with clip applied
    context?: {
      processParts?: boolean // set for outputs that play every part of a note
      scale?: unknown // the name of the last one that was applied
      trig?: unknown // what trigBy() plays it for
      perScene?: unknown // the landing that a note is for
      inFills?: boolean // only heard during a fill
      betweenFills?: boolean // only heard while there is none
    }
    withValue(fn: (value: unknown) => unknown): Hap
    withSpan(fn: (span: TimeSpan) => TimeSpan): Hap
  }
  interface QueryState {
    span: TimeSpan
    controls?: { cyclist?: string; heard?: boolean; ahead?: boolean; [name: string]: unknown }
    withSpan(fn: (span: TimeSpan) => TimeSpan): QueryState
    setSpan(span: TimeSpan): QueryState
  }
  // what asks the pattern for events, a little ahead of time
  interface Scheduler {
    started: boolean
    cps: number
    latency: number // seconds between the time it plans an event for and the time it is heard
    lastEnd?: number // the cycle up to which it has asked for events
    clock?: { duration: number }
    checkpoint?: { cycles: number; seconds: number } // where the tempo last changed
    pattern?: Pattern
    now(): number // in cycles
    setPattern?(pat: Pattern, ...rest: unknown[]): unknown
    getTime(): number // in seconds, of the audio clock
  }
  interface Editor {
    editor?: {
      state: { selection: { main: { head: number } }; doc: { toString(): string } }
      scrollDOM: HTMLElement
      coordsAtPos(position: number): { top: number; bottom: number } | null
      dispatch(change: { scrollIntoView?: boolean; changes?: { from: number; to: number; insert: string }[] }): void
    } // of CodeMirror
    setCode?(code: string): void
    repl?: { state?: { pending: boolean; evalError?: unknown; activeCode?: string }; scheduler?: Scheduler }
  }
  // Pattern.prototype.p, what `name: pattern` calls
  type Register = (this: Pattern, id?: unknown) => Pattern

  // superdough's audio graph
  // what an effect gets to know about a note
  interface ChainNote {
    audioContext: BaseAudioContext
    fx: object
    value: object
    start: number // the audio time
  }
  // what is in it goes around through feedbackGain, and gets out through delayGain
  type Delay = AudioNode & {
    feedbackGain?: AudioNode
    delayGain?: AudioNode
    delayTime?: AudioParam
    feedback?: AudioParam
  }
  interface Orbit {
    summingNode: AudioNode
    output: AudioNode
    getDjf?(value: number, at?: number): AudioWorkletNode // makes it the first time, between the two above
    reverbNode?: AudioNode
    delayNode?: Delay
    djfNode?: AudioWorkletNode
  }
  interface AudioController {
    nodes: Record<string, Orbit>
    buses?: Record<string, AudioNode>
    getBus?(bus: number | string): AudioNode
    output?: { channelMerger?: AudioNode | null; destinationGain?: AudioNode | null }
    audioContext: AudioContext
  }
  // with what only some browsers have
  type AudioContext = globalThis.AudioContext & {
    playbackStats?: { underrunEvents: number; underrunDuration: number }
    sinkId?: string | object
    setSinkId?(sink: string | { type: 'none' }): Promise<void>
  }
  // plays one event of a registered sound
  type SoundTrigger = (
    time: number,
    value: unknown,
    onended?: () => void,
    cps?: number,
  ) => SoundHandle | undefined | Promise<SoundHandle | undefined>
  type Envelope = [attack: number, decay: number, sustain: number, release: number]
  interface Running {
    nodes?: SoundHandle['nodes']
    stop(when?: number): void
  }
  interface Helpers {
    getFrequencyFromValue(value: object): number
    getADSRValues(given: unknown[], curve: string, otherwise: Envelope): Envelope
    getParamADSR(
      param: AudioParam,
      ...rest: [...Envelope, min: number, max: number, begin: number, end: number, curve: string]
    ): void
    getPitchEnvelope(param: AudioParam, value: object, begin: number, end: number): void
    getVibratoOscillator(param: AudioParam, value: object, begin: number): Running | undefined
    applyFM(param: AudioParam, value: object, begin: number): Running | undefined
    applyParameterModulators(
      context: BaseAudioContext,
      param: AudioParam,
      begin: number,
      end: number,
      envelope: object,
      lfo: object,
    ): AudioNode | undefined
    webAudioTimeout(context: BaseAudioContext, done: () => void, begin: number, end: number): Running
  }
  interface SoundHandle {
    node: AudioNode
    nodes?: Record<string, AudioNode | (AudioNode | undefined)[]>
    stop(when?: number): void
  }
}

declare class Pattern {
  constructor(query: (state: Strudel.QueryState) => Strudel.Hap[])
  query(state: Strudel.QueryState): Strudel.Hap[]
  p?: Strudel.Register
  filterValues(test: (value: unknown) => boolean): Pattern
  scale?(name: string): Pattern // missing without Strudel's tonal package
  queryArc(begin: number | Strudel.Time, end: number | Strudel.Time, controls?: object): Strudel.Hap[]
  withValue(fn: (value: unknown) => unknown): Pattern
  withContext(fn: (context: Strudel.Hap['context']) => Strudel.Hap['context']): Pattern
  withHaps(fn: (haps: Strudel.Hap[], state: Strudel.QueryState) => Strudel.Hap[]): Pattern
  set(controls: unknown): Pattern
  modulate?(type: string, config?: Record<string, unknown>, id?: unknown): Pattern // lfo, env and bmod
  rev(): Pattern
  early(time: unknown): Pattern
  // what the prebake adds
  fill(alt: unknown): Pattern // a pattern, or a function of this one
  fillAdd(extra: unknown): Pattern // the same
  fillSet(locks: unknown): Pattern
  perFill(): Pattern
  perScene(): Pattern
  perGrain(): Pattern
  lpg(ring: unknown): Pattern
  strum(seconds: unknown): Pattern
  mutate(amount: unknown): Pattern
  branch(count: unknown, path?: unknown): Pattern
  lengths(cycles: unknown): Pattern
  open(count: unknown): Pattern
  trigBy(track: string | Pattern, grid?: number | Pattern, threshold?: number | Pattern): Pattern
  tie(): Pattern
  trail(count: unknown, change?: (pattern: Pattern, index: number) => Pattern): Pattern
}
declare function signal(fn: (time: Strudel.Time, controls?: Strudel.QueryState['controls']) => unknown): Pattern
declare function stack(...patterns: Pattern[]): Pattern
declare function reify(value: unknown): Pattern
declare const silence: Pattern
declare function setGainCurve(fn: (gain: number) => number): void

// these may be missing, depending on the Strudel version
declare var getSuperdoughAudioController: (() => Strudel.AudioController | undefined) | undefined
declare var strudelMirror: Strudel.Editor | undefined
declare var getSound:
  | ((name: string) => { data?: { type?: string; fonts?: unknown }; onTrigger?: Strudel.SoundTrigger } | undefined)
  | undefined
declare var superdough: ((value: object, time: number, duration: number) => Promise<void>) | undefined
declare var getScheduleFunc: (() => ((hap: Strudel.Hap, time: number, cps: number) => void) | undefined) | undefined
declare var noteToMidi: ((note: string) => number) | undefined
declare var onTriggerSample:
  | ((time: number, value: unknown, onended: () => void, files: string[]) => Promise<Strudel.SoundHandle | undefined>)
  | undefined
declare var onTriggerSynth:
  | ((
      time: number,
      value: unknown,
      onended: () => void,
      files: string[],
      cps: number | undefined,
      length: number,
    ) => Promise<Strudel.SoundHandle | undefined>)
  | undefined
declare var getSampleBufferSource: ((value: unknown, files: string[]) => Promise<unknown>) | undefined
declare var getLoadedBuffer: ((url: string) => AudioBuffer | undefined) | undefined
declare var applyGainCurve: ((gain: number) => number) | undefined
declare var registerChainEffect:
  ((name: string, effect: (note: Strudel.ChainNote) => AudioNode | undefined) => void) | undefined
declare var soundMap:
  | {
      get(): Record<string, { data?: { type?: string; isReel?: boolean } } | undefined>
      setKey(name: string, sound: undefined): void
    }
  | undefined
declare var registerControl: ((names: string | string[], ...aliases: string[]) => unknown) | undefined
declare var registerSound: ((name: string, trigger: Strudel.SoundTrigger, data?: object) => void) | undefined

// what the prebake adds
declare var mixer: import('./mixer/types').Mixer
declare var liveInput: import('./live-input').LiveInput
declare var master: (change: (effects: Pattern) => Pattern) => Pattern
declare var lorenz: import('./patterns/chaos').Signals
declare var rossler: import('./patterns/chaos').Signals
declare var knob: (
  name: import('./shared/follow').Word,
  def: number,
  min?: number,
  max?: number,
  curve?: import('./shared/follow').Word | number, // a number is the size of its steps, as for slider()
) => Pattern
declare var knobLink: (
  leader: import('./shared/follow').Word,
  min: number,
  max: number,
  curve?: import('./shared/follow').Word,
  label?: import('./shared/follow').Word,
) => Pattern

// state that survives a re-evaluation of the prebake
declare var __extensions: Map<string, import('./shared/extensions').Extension>
declare var __liveInput: import('./live-input').Input
declare var __liveInputCleanup: ((reinstall?: boolean) => void) | undefined
declare var __effectsCleanup: ((reinstall?: boolean) => void) | undefined
declare var __master: import('./master').Master
declare var __masterCleanup: ((reinstall?: boolean) => void) | undefined
declare var setResolution: ((width: number, height: number) => void) | undefined // of hydra, once a pattern uses it
declare var initHydra: ((options?: object) => Promise<Strudel.Hydra>) | undefined
declare var s0: { clear(): void } // a source of hydra, once a pattern uses it
declare var speed: unknown // of hydra while it draws, otherwise the control
declare var __mixerCleanup: ((reinstall?: boolean) => void) | undefined
declare var __mixerState: import('./mixer/state').State
declare var __mixerFillKeys: import('./mixer/fills').FillKeys
declare var __mixerFillSeen: Set<string>
declare var __mixerFillCount: import('./mixer/fills').FillCount
declare var __mixerFillState: Map<string, import('./mixer/fills').FillSlots>
declare var __mixerOrbitsOf: Map<string, Set<number>>
declare var __mixerUsers: Map<number, Set<string>>
declare var __mixerGates: Map<AudioNode, import('./mixer/audio').Gate>
declare var __mixerKnobSources: Map<string, import('./mixer/live-knobs').Source>
declare var __nativeConnect: import('./mixer/audio').Connect

interface VimRegister {
  linewise: boolean
  setText(text?: string, linewise?: boolean, blockwise?: boolean): void
  toString(): string
}
interface VimRegisterController {
  unnamedRegister: VimRegister
  registers: Record<string, VimRegister>
  isValidRegister(name?: string | null): unknown
  pushText(
    name: string | null | undefined,
    operator: string,
    text: string,
    linewise?: boolean,
    blockwise?: boolean,
  ): void
}
interface Window {
  Vim?: { getRegisterController?(): VimRegisterController }
}
interface BaseAudioContext {
  createFeedbackDelay?(wet: number, time: number, feedback: number): Strudel.Delay // added by superdough
}

// in browsers based on Chromium, in seconds
interface MediaTrackConstraintSet {
  latency?: ConstrainDouble
}
interface MediaTrackSettings {
  latency?: number
}
