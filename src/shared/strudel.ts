// Everything the mixer uses of Strudel that Strudel doesn't promise to keep.
// When an update of Strudel breaks the mixer, this is the file to fix.

import type { Controls } from './controls'

// superdough's audio graph
export const audioController = () => globalThis.getSuperdoughAudioController?.()

export const registerSound = (name: string, trigger: Strudel.SoundTrigger, data?: object) =>
  globalThis.registerSound?.(name, trigger, data)

// Lets `see` look at each note that is about to start, when its orbit is there already. Superdough calls an effect for
// notes that have its control, and it gives all of them a duration. Returns a function that undoes this.
export function watchNotes(see: (value: Controls, context: BaseAudioContext, start: number) => void) {
  const register = globalThis.registerChainEffect
  register?.('duration', ({ value, audioContext, start }) => void see(value as Controls, audioContext, start))
  return () => register?.('duration', () => undefined)
}

// Strudel makes an orbit with the first note on it, which is late for what has to be there when that note starts. It does
// that for a rest as well.
export function makeOrbit({ orbit, channels }: Controls) {
  const now = audioController()?.audioContext.currentTime ?? 0
  void globalThis.superdough?.({ s: '~', orbit, channels }, now + 0.1, 0)
}

// what superdough makes its own synths with
export const helpers = () => globalThis as unknown as Strudel.Helpers

// Superdough's list of what can be modulated calls some parameters of its worklets by another name than
// the worklets do, and fails on them. It also looks for a property of the node, so give it one.
// Returns a function that undoes this.
const PARAM_NAMES = { rate: 'frequency', sync: 'frequency', Q: 'q', dc: 'dcoffset' }
export function nameWorkletParams() {
  const proto = globalThis.AudioWorkletNode?.prototype
  const missing = Object.entries(PARAM_NAMES).filter(([name]) => proto && !(name in proto))
  missing.forEach(([name, actual]) =>
    Object.defineProperty(proto, name, {
      configurable: true,
      get(this: AudioWorkletNode) {
        return this.parameters.get(actual)
      },
    }),
  )
  return () => missing.forEach(([name]) => Reflect.deleteProperty(proto, name))
}

// Give parts of a note a name, for bmod to find them by. When a note has no node for a control, bmod looks
// for one with the name of the control itself, up to and including what comes after a _. No note has a
// node for busgain, which is a gain, so this reaches the gain of a node called busgain_...
export const partName = (part: string) => 'busgain_' + part
export const pitchPartName = (part: string) => 'lfo_' + part // the same, for a frequency

// An LFO of superdough cuts off what is outside of the depth it started with. These let one go further, for when
// something changes that depth: watchLfo is for when it is connected, and freeLfo for when its depth or offset is.
const lfos = new WeakMap<AudioParam, () => void>()
export function watchLfo(node: AudioNode) {
  if (!(node instanceof AudioWorkletNode)) return
  const [depth, offset, min, max] = ['depth', 'dcoffset', 'min', 'max'].map((name) => node.parameters.get(name))
  if (!depth || !offset || !min || !max) return
  const isAt = (param: AudioParam, value: number) => Math.abs(param.value - value) <= 1e-6 * Math.abs(value) + 1e-9
  // other limits are there for a reason, such as to keep a frequency above 0
  if (!isAt(min, offset.value * depth.value) || !isAt(max, (offset.value + 1) * depth.value)) return
  const free = () => {
    min.value = -1e9
    max.value = 1e9
  }
  lfos.set(depth, free)
  lfos.set(offset, free)
}
export const freeLfo = (param: AudioParam) => lfos.get(param)?.()

// a parameter of a worklet as a part of its own, which bmod finds by `name`
export const partOf = (name: string, param: AudioParam) =>
  ({ parameters: new Map([[name, param]]) }) as unknown as AudioNode

type Sound = NonNullable<ReturnType<NonNullable<typeof globalThis.getSound>>>
// Lets `see` look at each note of a sound right after it is made, once for each name in `by`. Returns a function that
// undoes this.
type See = (value: unknown, handle: Strudel.SoundHandle) => void
const watched = new WeakMap<Sound, { all: Map<string, See>; undo(): void }>()
export function watchSound(name: string, by: string, see: See) {
  const sound = globalThis.getSound?.(name)
  if (!sound?.onTrigger || watched.get(sound)?.all.has(by)) return
  const { onTrigger } = sound
  const all = watched.get(sound)?.all ?? new Map<string, See>()
  if (!watched.has(sound)) {
    const done = (value: unknown, handle?: Strudel.SoundHandle) => {
      if (handle) all.forEach((see) => see(value, handle))
      return handle
    }
    sound.onTrigger = (time, value, ...rest) => {
      const handle = onTrigger(time, value, ...rest)
      return handle instanceof Promise ? handle.then((h) => done(value, h)) : done(value, handle)
    }
    watched.set(sound, { all, undo: () => (sound.onTrigger = onTrigger) })
  }
  all.set(by, see)
  return () => {
    all.delete(by)
    if (all.size) return
    watched.get(sound)?.undo()
    watched.delete(sound)
  }
}

// what kind of sound a name stands for
export const soundData = (name: string) => globalThis.getSound?.(name)?.data

const repl = () => globalThis.strudelMirror?.repl

// how the last evaluation went
export const evaluationState = (): 'running' | 'failed' | 'done' => {
  const state = repl()?.state
  if (state?.pending) return 'running'
  return state?.evalError ? 'failed' : 'done'
}

// what asks the patterns for events, while it is playing
export const scheduler = () => {
  const s = repl()?.scheduler
  return s?.started ? s : undefined
}

// the same, also while it isn't
export const stoppedOrNot = () => repl()?.scheduler

// the pattern it was given last. A new one for every evaluation that worked.
export const playing = () => repl()?.scheduler?.pattern

// cycles per second
export const cps = () => repl()?.scheduler?.cps ?? 0.5

// the audio time at which a cycle is heard: now() runs ahead of what you hear by the difference at the end
export const heardAt = (s: Strudel.Scheduler, cycle: number) =>
  s.getTime() + (cycle - s.now()) / s.cps + s.latency - (s.clock?.duration ?? 0)

// and the other way around
export const cycleAt = (s: Strudel.Scheduler, time: number) =>
  s.now() + (time - s.getTime() - s.latency + (s.clock?.duration ?? 0)) * s.cps

// plays a note at its time, as the scheduler does
const play = (s: Strudel.Scheduler, hap: Strudel.Hap) =>
  globalThis.getScheduleFunc?.()?.(hap, heardAt(s, hap.whole!.begin.valueOf()), s.cps)

export const SOON = 0.012 // seconds that it takes to start a note
// the first cycle on which a note can still start, from a time on
export const soonest = (s: Strudel.Scheduler, time = 0) => cycleAt(s, Math.max(time, s.getTime() + SOON))

// What the scheduler already asked for from a cycle on is asked again, as it does, and the notes that weren't there
// yet are played at once. It plans the rest itself.
export function playMissed(s: Strudel.Scheduler, cycle: number, isMissed: (hap: Strudel.Hap) => boolean) {
  if (s.lastEnd === undefined || cycle >= s.lastEnd) return
  for (const hap of playing()?.queryArc(cycle, s.lastEnd, { _cps: s.cps, cyclist: 'cyclist' }) ?? [])
    if (hap.hasOnset() && isMissed(hap)) play(s, hap)
}

// and the cycle that is heard now
export const heardNow = (s: Strudel.Scheduler) => s.now() - (s.latency - (s.clock?.duration ?? 0)) * s.cps

// The repl assigns Pattern.prototype.p at the start of each evaluation: wrap whatever it assigns.
// Returns a function that undoes this.
export function hookRegister(wrap: (register: Strudel.Register) => Strudel.Register, onAssign: () => void) {
  let raw: Strudel.Register | undefined = Object.getOwnPropertyDescriptor(Pattern.prototype, 'p')?.value
  let wrapped = raw && wrap(raw)
  Object.defineProperty(Pattern.prototype, 'p', {
    configurable: true,
    get: () => wrapped || undefined,
    set: (fn: Strudel.Register) => {
      raw = fn
      wrapped = wrap(fn)
      onAssign()
    },
  })
  return () => {
    Object.defineProperty(Pattern.prototype, 'p', { configurable: true, writable: true, value: raw })
  }
}

// The audio time at which superdough starts a note, by the scheduler's own calculation. For use while the
// scheduler asks for events. Undefined for schedulers that calculate it otherwise.
export const startOf = (cycle: number) => {
  const s = repl()?.scheduler
  return s?.checkpoint && (cycle - s.checkpoint.cycles) / s.cps + s.checkpoint.seconds + s.latency
}

// Wrap the patterns the scheduler is given: the whole of what plays, with all() applied to it.
export function hookScheduler(wrap: (pat: Pattern) => Pattern) {
  let undo = () => {}
  let hooked: Strudel.Scheduler | undefined
  return {
    // the scheduler exists by the time code is evaluated, but not yet when the prebake runs
    hook() {
      const s = repl()?.scheduler
      if (!s?.setPattern || s === hooked) return
      undo()
      hooked = s
      const own = Object.getOwnPropertyDescriptor(s, 'setPattern')
      const { setPattern } = s
      s.setPattern = (pat, ...rest) => setPattern.call(s, wrap(pat), ...rest)
      undo = () => {
        if (own) Object.defineProperty(s, 'setPattern', own)
        else Reflect.deleteProperty(s, 'setPattern')
      }
    },
    unhook: () => undo(),
  }
}

// the pattern that was evaluated last. Only updated once its evaluation has run.
const ACTIVE_PATTERN = 'activePattern'
export const activePatternId = () => {
  const id = sessionStorage.getItem(ACTIVE_PATTERN)
  return id === 'null' ? null : id // as Strudel stores it when you delete the pattern
}
// the pattern in the editor, also before it is evaluated. A new one has no id yet.
export const openPatternId = (): string | null => {
  try {
    const open: { id?: string } | null = JSON.parse(sessionStorage.getItem('viewingPatternData') || 'null')
    return open ? open.id || null : activePatternId()
  } catch (e) {
    return activePatternId()
  }
}

// the patterns saved in the repl. Empty when there are none, or when they can't be read.
const USER_PATTERNS = 'strudel-settingsuserPatterns'
export const userPatternIds = (): string[] => {
  try {
    const patterns: unknown = JSON.parse(localStorage.getItem(USER_PATTERNS) || 'null')
    return patterns && typeof patterns === 'object' ? Object.keys(patterns) : []
  } catch (e) {
    return []
  }
}

// the element around the editor
export const codePane = () => document.querySelector<HTMLElement>('.code-container')

// Changes the size of the editor. When that would hide the cursor, the code scrolls along with it.
export function keepCursorInView(resize: () => void) {
  const editor = globalThis.strudelMirror?.editor
  const isInView = () => {
    const cursor = editor?.coordsAtPos(editor.state.selection.main.head)
    const pane = editor?.scrollDOM.getBoundingClientRect()
    return !!cursor && !!pane && cursor.top >= pane.top && cursor.bottom <= pane.bottom
  }
  const wasInView = isInView()
  resize()
  if (wasInView && !isInView()) editor?.dispatch({ scrollIntoView: true })
}

// calls `then` when a pattern is loaded into the editor, which isn't when you edit or evaluate the code. Returns a
// function that undoes this.
export function onLoad(then: () => void) {
  const mirror = globalThis.strudelMirror
  if (!mirror?.setCode) return () => {}
  const { setCode } = mirror
  mirror.setCode = (code) => {
    setCode.call(mirror, code)
    then()
  }
  return () => void Reflect.deleteProperty(mirror, 'setCode')
}

// places in the open code, but for those in a comment
const openCode = () => globalThis.strudelMirror?.editor?.state.doc.toString() ?? ''
const placesOf = (what: RegExp, code = openCode()) => {
  return [...code.matchAll(what)].filter(
    ({ index }) => !/(^|\s)\/\//.test(code.slice(code.lastIndexOf('\n', index) + 1, index)),
  )
}
export const isInCode = (what: RegExp) => placesOf(what).length > 0
export const isEvaluated = (what: RegExp) => placesOf(what, repl()?.state?.activeCode ?? '').length > 0
// one change for all of them, so that one undo of the editor brings them back. Returns whether there were any.
export function replaceInCode(what: RegExp, insert: string) {
  const changes = placesOf(what).map(({ index, 0: { length } }) => ({ from: index, to: index + length, insert }))
  if (changes.length) globalThis.strudelMirror?.editor?.dispatch({ changes })
  return changes.length > 0
}

// what of the above is there, by name
export const dependencies = (): Record<string, boolean> => ({
  'Pattern/signal/stack': typeof Pattern === 'function' && typeof signal === 'function' && typeof stack === 'function',
  getSuperdoughAudioController: typeof globalThis.getSuperdoughAudioController === 'function',
  registerSound: typeof globalThis.registerSound === 'function',
  strudelMirror: !!repl()?.state && !!repl()?.scheduler?.setPattern,
  '.code-container': !!codePane(),
  activePattern: !!activePatternId(),
  userPatterns: !!localStorage.getItem(USER_PATTERNS),
})
