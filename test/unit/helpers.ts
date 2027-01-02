import * as core from '@strudel/core'
import { afterEach, beforeEach, vi } from 'vitest'
import { installFeature } from '../../src/feature'
import { installLiveInput } from '../../src/live-input'
import { installPerformanceMixer } from '../../src/mixer'
import type { State } from '../../src/mixer/state'

// The mixer runs against real Strudel patterns, with a fake repl, audio graph and clock.

export const FRAME = 16 // one animation frame
export const SYNC = 15 // one gate sync
export const SETTLE = 100 // an evaluation counts as finished after this

class FakeAudioNode {
  outputs: FakeAudioNode[] = []
  gain = {
    value: 1,
    setTargetAtTime: (v: number) => (this.gain.value = v),
    setValueAtTime: (v: number) => (this.gain.value = v),
    linearRampToValueAtTime: (v: number) => (this.gain.value = v),
    cancelScheduledValues: () => {},
  }
  constructor(readonly context: FakeContext) {}
  connect(dest: FakeAudioNode) {
    this.outputs.push(dest)
    return dest
  }
  disconnect(dest?: FakeAudioNode) {
    this.outputs = dest ? this.outputs.filter((node) => node !== dest) : []
  }
}
class FakeContext {
  currentTime = 0
  createGain = () => new FakeAudioNode(this)
  createMediaStreamSource = (_stream: MediaStream) => new FakeAudioNode(this)
}

let audioContext: FakeContext
let nodes: Record<number, { summingNode: FakeAudioNode; reverbNode?: FakeAudioNode }>
let playing: { id: string; pattern: any }[]

const g = globalThis as any

export const install = () => {
  installFeature('liveInput', installLiveInput)
  installFeature('mixer', installPerformanceMixer)
}
export const state = () => g.__mixerState as State
export const wait = (ms: number) => vi.advanceTimersByTime(ms)

// what the repl does with a piece of code: it assigns Pattern.prototype.p, then runs the code
export function startEvaluation(code: () => void) {
  playing = []
  const s = fakeScheduler()
  core.Pattern.prototype.p = function (id: string) {
    playing.push({ id, pattern: this })
    return this
  }
  code()
  if (!s || g.strudelMirror.repl.state.evalError) return // it doesn't get code with an error
  // each track the way the scheduler gets it, after the mixer's last step
  playing = playing.map(({ id, pattern }) => {
    s.setPattern(pattern)
    return { id, pattern: s.pattern }
  })
}
// a scheduler that keeps the pattern it is given, unless the test has its own
function fakeScheduler() {
  const { repl } = (g.strudelMirror ??= { repl: { state: { pending: false } } })
  const s = (repl.scheduler ??= {})
  if (s.setPattern && !s.fake) return
  s.fake = true
  s.setPattern ??= (pattern: unknown) => (s.pattern = pattern)
  return s
}
export function evaluate(code: () => void) {
  startEvaluation(code)
  wait(SETTLE)
}
// code with an error in it: what comes before the error has run
export function evaluateWithError(code: () => void) {
  g.strudelMirror = { repl: { state: { pending: false, evalError: new Error('typo') } } }
  evaluate(code)
  delete g.strudelMirror
}
// one track per name, each playing a single note
export const tracks =
  (...names: string[]) =>
  () =>
    names.forEach((n) => core.note('c3').p(n))

// the patterns of the tracks, as the repl gets them
export { patterns as playing }
const patterns = () => playing.map((t) => t.pattern)
// the ids the repl got, after the mixer removed its markers
export const replIds = () => playing.map((t) => t.id)
const query = (id: string, cycle: number, controls?: object, end = cycle + 1): any[] =>
  playing
    .find((t) => t.id === id)!
    .pattern.queryArc(cycle, end, controls)
    .map((h: any) => h.value)
// the values the events of a track have in a cycle, as queried by the scheduler
export const values = (id: string, cycle = 0, end?: number) => query(id, cycle, { cyclist: 'cyclist' }, end)
// the same, as queried by Strudel's drawing code
export const drawnValues = (id: string, cycle = 0) => query(id, cycle)

// what the scheduler and superdough do for a cycle: query every track, and create the orbits they use
export function play(cycle = 0) {
  playing.forEach(({ id }) =>
    values(id, cycle).forEach(({ orbit }) => {
      nodes[orbit] ??= { summingNode: new FakeAudioNode(audioContext) }
    }),
  )
  wait(SYNC)
}
// whether an orbit can be heard
export const isOpen = (orbit: number) => g.__mixerGates.get(nodes[orbit].summingNode).gate.gain.value === 1
export const orbitOf = (track: string) => state().orbitOf[track]
export const orbitNodes = () => nodes
export const newNode = () => new FakeAudioNode(audioContext)

export function key(type: 'keydown' | 'keyup', code: string, opts: KeyboardEventInit = {}) {
  const e = new KeyboardEvent(type, { code, key: code, altKey: true, cancelable: true, ...opts })
  window.dispatchEvent(e)
  return e
}
// alt + a key, pressed and released while alt stays down
export function press(code: string, opts: KeyboardEventInit = {}) {
  key('keydown', code, opts)
  key('keyup', code, opts)
}
export const releaseAlt = () => key('keyup', 'AltLeft', { key: 'Alt', altKey: false })

// what the dock shows after a frame
export function dock() {
  wait(FRAME)
  const el = document.querySelector<HTMLElement>('#mixer-dock')!
  const [panels, bar] = [...el.children] as HTMLElement[]
  const [knobs, help] = [...panels.children] as HTMLElement[]
  const [scenes, chain, fader, mode] = [...bar.children] as HTMLElement[]
  return {
    el,
    help,
    knobs,
    scenes,
    chain,
    fader,
    mode,
    cells: [...knobs.querySelectorAll<HTMLElement>('[data-r=track]')],
  }
}

// a fresh page with the mixer installed, for every test of the file that calls this
export function useMixer() {
  beforeEach(() => {
    vi.useFakeTimers()
    localStorage.clear()
    sessionStorage.clear()
    document.body.innerHTML = '<div class="code-container"></div>'
    audioContext = new FakeContext()
    nodes = {}
    playing = []
    const { Pattern, signal, stack, reify } = core
    Object.assign(g, {
      Pattern,
      signal,
      stack,
      reify,
      AudioNode: FakeAudioNode,
      AudioParam: class {},
      registerSound: vi.fn(),
    })
    g.getSuperdoughAudioController = () => ({ nodes, audioContext })
    install()
    vi.spyOn(console, 'warn')
  })
  afterEach(() => {
    vi.spyOn(console, 'log').mockImplementation(() => {})
    g.mixer.hardReset()
    g.__liveInputCleanup()
    delete core.Pattern.prototype.p
    delete g.strudelMirror
    vi.restoreAllMocks()
    vi.useRealTimers()
  })
}
