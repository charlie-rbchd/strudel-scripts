// Everything the mixer uses of Strudel that Strudel doesn't promise to keep.
// When an update of Strudel breaks the mixer, this is the file to fix.

// superdough's audio graph
export const audioController = () => globalThis.getSuperdoughAudioController?.()

export const registerSound = (name: string, trigger: Strudel.SoundTrigger, data?: object) =>
  globalThis.registerSound?.(name, trigger, data)

// Superdough's list of what can be modulated calls some parameters of its worklets by another name than
// the worklets do, and fails on them. It also looks for a property of the node, so give it one.
// Returns a function that undoes this.
const PARAM_NAMES = { rate: 'frequency', sync: 'frequency', Q: 'q' }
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

type Sound = NonNullable<ReturnType<NonNullable<typeof globalThis.getSound>>>
// Lets `see` look at each note of a sound right after it is made. Returns a function that undoes this.
const watched = new WeakSet<Sound>()
export function watchSound(name: string, see: (value: unknown, handle: Strudel.SoundHandle) => void) {
  const sound = globalThis.getSound?.(name)
  if (!sound?.onTrigger || watched.has(sound)) return
  const { onTrigger } = sound
  const done = (value: unknown, handle?: Strudel.SoundHandle) => {
    if (handle) see(value, handle)
    return handle
  }
  sound.onTrigger = (time, value, ...rest) => {
    const handle = onTrigger(time, value, ...rest)
    return handle instanceof Promise ? handle.then((h) => done(value, h)) : done(value, handle)
  }
  watched.add(sound)
  return () => {
    sound.onTrigger = onTrigger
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

// cycles per second
export const cps = () => repl()?.scheduler?.cps ?? 0.5

// the audio time at which a cycle is heard: now() runs ahead of what you hear by the difference at the end
export const heardAt = (s: Strudel.Scheduler, cycle: number) =>
  s.getTime() + (cycle - s.now()) / s.cps + s.latency - (s.clock?.duration ?? 0)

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

// the pattern that is open. Only updated once its evaluation has run.
const ACTIVE_PATTERN = 'activePattern'
export const activePatternId = () => sessionStorage.getItem(ACTIVE_PATTERN)

// the same, but known before its code runs
export const openPatternId = (): string | null => {
  try {
    const open: { id?: string } | null = JSON.parse(sessionStorage.getItem('viewingPatternData') || 'null')
    return open?.id || activePatternId()
  } catch (e) {
    return activePatternId()
  }
}

// the code of the evaluation that is running
export const code = () => repl()?.state?.code ?? ''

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
